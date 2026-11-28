import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { countVerses } from "../../shared/quran";
import type {
  AttendanceExportData,
  IncomeExportData,
  MemorizationExportData,
} from "./reports.types";

export type ExportFormat = "pdf" | "csv";

export interface ReportFile {
  filename: string;
  fallbackFilename: string;
  contentType: string;
  body: Buffer | string;
}

interface SummaryItem {
  label: string;
  value: string | number | null;
}

interface TableSection {
  title: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
  weights?: number[];
}

const pad = (value: number) => String(value).padStart(2, "0");
const periodLabel = (period: { year: number; month: number }) =>
  `${period.year}-${pad(period.month)}`;

const formatRate = (value: number) => `${value}%`;
const formatEvaluation = (value: number | null) =>
  value === null ? "-" : String(value);

function pdfText(text: string): string {
  return text.replace(/[\p{Script=Arabic}\p{M}]+(?:\s+[\p{Script=Arabic}\p{M}]+)*/gu, (phrase) =>
    phrase.split(/\s+/u).reverse().join(" "),
  );
}

function fontPath(filename: string): string {
  const candidates = [
    path.resolve(__dirname, "../../../assets/fonts", filename),
    path.resolve(__dirname, "../../../../assets/fonts", filename),
  ];
  const resolved = candidates.find(existsSync);
  if (!resolved) throw new Error(`Arabic report font not found: ${filename}`);
  return resolved;
}

const regularFont = fontPath("DejaVuSans.ttf");
const boldFont = fontPath("DejaVuSans-Bold.ttf");

function csvEscape(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvFile(
  filename: string,
  fallbackFilename: string,
  summary: SummaryItem[],
  sections: TableSection[],
): ReportFile {
  const lines: Array<Array<string | number | null>> = [
    ["البيان", "القيمة"],
    ...summary.map((item) => [item.label, item.value]),
  ];

  for (const section of sections) {
    lines.push([]);
    lines.push([section.title]);
    lines.push(section.headers);
    lines.push(...section.rows);
  }

  const content = lines.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  return {
    filename,
    fallbackFilename,
    contentType: "text/csv; charset=utf-8",
    body: `\uFEFF${content}\r\n`,
  };
}

function drawTable(doc: PDFKit.PDFDocument, section: TableSection): void {
  const weights = section.weights ?? section.headers.map(() => 1);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const contentWidth =
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const widths = weights.map((weight) => (weight / totalWeight) * contentWidth);
  const bottom = doc.page.height - doc.page.margins.bottom;

  const drawRow = (cells: Array<string | number | null>, header: boolean): void => {
    const texts = cells.map((cell) => pdfText(cell === null ? "" : String(cell)));
    doc.font(header ? boldFont : regularFont).fontSize(8);

    const heights = texts.map((text, index) =>
      doc.heightOfString(text, {
        width: Math.max((widths[index] ?? 0) - 6, 10),
      }),
    );
    const rowHeight = Math.max(...heights, 8) + 6;

    if (doc.y + rowHeight > bottom) {
      doc.addPage();
      if (!header) drawRow(section.headers, true);
    }

    const y = doc.y;
    let x = doc.page.width - doc.page.margins.right;

    texts.forEach((text, index) => {
      const width = widths[index] ?? 0;
      x -= width;
      doc
        .rect(x, y, width, rowHeight)
        .lineWidth(0.5)
        .strokeColor("#b0b0b0")
        .stroke();
      doc
        .fillColor("#000000")
        .text(text, x + 3, y + 3, {
          width: Math.max(width - 6, 10),
          align: "right",
        });
    });

    doc.y = y + rowHeight;
  };

  doc.x = doc.page.margins.left;
  doc
    .font(boldFont)
    .fontSize(11)
    .fillColor("#000000")
    .text(pdfText(section.title), { align: "right" });
  doc.moveDown(0.3);

  drawRow(section.headers, true);
  for (const row of section.rows) drawRow(row, false);

  doc.moveDown(0.7);
}

function pdfFile(
  filename: string,
  fallbackFilename: string,
  title: string,
  summary: SummaryItem[],
  sections: TableSection[],
): Promise<ReportFile> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () =>
      resolve({
        filename,
        fallbackFilename,
        contentType: "application/pdf",
        body: Buffer.concat(chunks),
      }),
    );
    doc.on("error", reject);

    doc.font(boldFont).fontSize(18).text(pdfText(title), { align: "right" });
    doc.moveDown(0.5);
    doc.font(regularFont).fontSize(10);

    const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const valueWidth = contentWidth * 0.4;
    const labelWidth = contentWidth - valueWidth;
    const valueX = doc.page.margins.left;
    const labelX = valueX + valueWidth;
    for (const item of summary) {
      const value = item.value === null ? "-" : String(item.value);
      const y = doc.y;
      const label = pdfText(item.label);
      const rowHeight = Math.max(
        doc.heightOfString(label, { width: labelWidth }),
        doc.heightOfString(value, { width: valueWidth }),
      );
      doc.text(label, labelX, y, { width: labelWidth, align: "right" });
      doc.text(value, valueX, y, { width: valueWidth, align: "right" });
      doc.y = y + rowHeight;
    }

    doc.moveDown();

    for (const section of sections) drawTable(doc, section);

    doc.end();
  });
}

function buildFile(
  filename: string,
  fallbackFilename: string,
  title: string,
  summary: SummaryItem[],
  sections: TableSection[],
  format: ExportFormat,
): Promise<ReportFile> | ReportFile {
  return format === "csv"
    ? csvFile(filename, fallbackFilename, summary, sections)
    : pdfFile(filename, fallbackFilename, title, summary, sections);
}

export function buildMemorizationExport(
  data: MemorizationExportData,
  format: ExportFormat,
): Promise<ReportFile> | ReportFile {
  const label = periodLabel(data.period);
  const summary: SummaryItem[] = [
    { label: "الفترة", value: label },
    {
      label: "المجموعة",
      value:
        data.groupName ??
        (data.groupId !== undefined ? `#${data.groupId}` : "جميع المجموعات"),
    },
    {
      label: "الطالب",
      value:
        data.studentName ??
        (data.studentId !== undefined ? `#${data.studentId}` : "جميع الطلاب"),
    },
    { label: "عدد الطلاب", value: data.summary.totalStudents },
    { label: "جلسات الحفظ الجديد", value: data.summary.totalNewSessions },
    { label: "جلسات المراجعة", value: data.summary.totalRevisionSessions },
    {
      label: "إجمالي الجلسات",
      value: data.summary.totalNewSessions + data.summary.totalRevisionSessions,
    },
    { label: "إجمالي الآيات المسجلة", value: data.summary.totalRecordedVerses },
    { label: "متوسط التقييم", value: formatEvaluation(data.summary.averageEvaluation) },
  ];

  const studentRows = data.students.map((student) => [
    `${student.firstName} ${student.lastName}`,
    student.groupName,
    student.newSessions,
    student.revisionSessions,
    student.totalSessions,
    student.recordedVerses,
    formatEvaluation(student.averageEvaluation),
  ]);

  const recordRows = data.records.map((record) => [
    record.sessionDate,
    `${record.firstName} ${record.lastName}`,
    record.groupName,
    record.type === "NEW" ? "جديد" : "مراجعة",
    `${record.startSurahNumber}:${record.startVerse}-${record.endSurahNumber}:${record.endVerse}`,
    countVerses(
      record.startSurahNumber,
      record.startVerse,
      record.endSurahNumber,
      record.endVerse,
    ),
    formatEvaluation(record.evaluation),
  ]);

  return buildFile(
    `تقرير-الحفظ-${label}.${format}`,
    `memorization-report-${label}.${format}`,
    "تقرير الحفظ والمراجعة",
    summary,
    [
      {
        title: "ملخص حسب الطالب",
        headers: [
          "الطالب",
          "المجموعة",
          "حفظ جديد",
          "مراجعة",
          "الإجمالي",
          "الآيات",
          "متوسط التقييم",
        ],
        rows: studentRows,
        weights: [2.4, 1.8, 0.8, 0.9, 0.8, 0.8, 1.1],
      },
      {
        title: "تفاصيل الجلسات",
        headers: [
          "التاريخ",
          "الطالب",
          "المجموعة",
          "النوع",
          "نطاق السور",
          "الآيات",
          "التقييم",
        ],
        rows: recordRows,
        weights: [1.2, 2.2, 1.6, 0.9, 1.5, 0.7, 0.9],
      },
    ],
    format,
  );
}

export function buildAttendanceExport(
  data: AttendanceExportData,
  format: ExportFormat,
): Promise<ReportFile> | ReportFile {
  const label = periodLabel(data.period);
  const summary: SummaryItem[] = [
    { label: "الفترة", value: label },
    {
      label: "المجموعة",
      value:
        data.groupName ??
        (data.groupId !== undefined ? `#${data.groupId}` : "جميع المجموعات"),
    },
    {
      label: "الطالب",
      value:
        data.studentName ??
        (data.studentId !== undefined ? `#${data.studentId}` : "جميع الطلاب"),
    },
    { label: "عدد الطلاب", value: data.summary.totalStudents },
    { label: "إجمالي الجلسات", value: data.summary.totalSessions },
    { label: "حاضر", value: data.summary.present },
    { label: "غائب", value: data.summary.absent },
    { label: "متأخر", value: data.summary.late },
    { label: "بعذر", value: data.summary.excused },
    { label: "إجمالي الحضور", value: data.summary.present + data.summary.late },
    { label: "نسبة الحضور", value: formatRate(data.summary.attendanceRate) },
  ];

  const rows = data.students.map((student) => [
    `${student.firstName} ${student.lastName}`,
    student.groupName,
    student.sessions,
    student.present,
    student.absent,
    student.late,
    student.excused,
    student.attended,
    formatRate(student.attendanceRate),
  ]);

  return buildFile(
    `تقرير-الحضور-${label}.${format}`,
    `attendance-report-${label}.${format}`,
    "تقرير الحضور",
    summary,
    [
      {
        title: "ملخص حسب الطالب",
        headers: [
          "الطالب",
          "المجموعة",
          "الجلسات",
          "حاضر",
          "غائب",
          "متأخر",
          "بعذر",
          "إجمالي الحضور",
          "النسبة",
        ],
        rows,
        weights: [2.4, 1.7, 0.9, 0.9, 0.9, 0.8, 0.9, 0.9, 0.8],
      },
    ],
    format,
  );
}

export function buildIncomeExport(
  data: IncomeExportData,
  format: ExportFormat,
): Promise<ReportFile> | ReportFile {
  const label =
    data.summary.month !== undefined
      ? `${data.summary.year}-${pad(data.summary.month)}`
      : String(data.summary.year);
  const summary: SummaryItem[] = [
    { label: "الفترة", value: label },
    { label: "العملة", value: data.summary.currency },
    { label: "إجمالي الإيرادات (بالوحدات الصغرى)", value: data.summary.totalIncomeMinor },
    { label: "عدد الدفعات", value: data.summary.totalPayments },
    { label: "عدد الطلاب الذين سددوا", value: data.summary.totalStudents },
  ];

  const total = data.summary.totalIncomeMinor;
  const monthlyRows = data.monthly.map((row) => [
    `${data.summary.year}-${pad(row.month)}`,
    row.paymentCount,
    row.amountMinor,
    total === 0 ? "0%" : formatRate(Math.round((row.amountMinor / total) * 10000) / 100),
  ]);

  const studentRows = data.students.map((student) => [
    `${student.firstName} ${student.lastName}`,
    student.groupName ?? "-",
    student.paymentCount,
    student.totalIncomeMinor,
    student.lastPaymentDate,
  ]);

  return buildFile(
    `تقرير-الإيرادات-${label}.${format}`,
    `income-report-${label}.${format}`,
    "تقرير الإيرادات",
    summary,
    [
      {
        title: "التفصيل الشهري",
        headers: ["الشهر", "عدد الدفعات", "المبلغ (بالوحدات الصغرى)", "النسبة"],
        rows: monthlyRows,
        weights: [1.2, 1, 1.4, 0.8],
      },
      {
        title: "التفصيل حسب الطالب",
        headers: ["الطالب", "المجموعة", "عدد الدفعات", "الإجمالي (بالوحدات الصغرى)", "آخر دفعة"],
        rows: studentRows,
        weights: [2.4, 1.8, 0.9, 1.3, 1.1],
      },
    ],
    format,
  );
}
