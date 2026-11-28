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

function csvEscape(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvFile(
  filename: string,
  summary: SummaryItem[],
  sections: TableSection[],
): ReportFile {
  const lines: Array<Array<string | number | null>> = [
    ["Metric", "Value"],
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
    contentType: "text/csv; charset=utf-8",
    body: `${content}\r\n`,
  };
}

function drawTable(doc: PDFKit.PDFDocument, section: TableSection): void {
  const weights = section.weights ?? section.headers.map(() => 1);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const contentWidth =
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const widths = weights.map((weight) => (weight / totalWeight) * contentWidth);
  const startX = doc.page.margins.left;
  const bottom = doc.page.height - doc.page.margins.bottom;

  const drawRow = (cells: Array<string | number | null>, header: boolean): void => {
    const texts = cells.map((cell) => (cell === null ? "" : String(cell)));
    doc.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(8);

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
    let x = startX;

    texts.forEach((text, index) => {
      const width = widths[index] ?? 0;
      doc
        .rect(x, y, width, rowHeight)
        .lineWidth(0.5)
        .strokeColor("#b0b0b0")
        .stroke();
      doc
        .fillColor("#000000")
        .text(text, x + 3, y + 3, { width: Math.max(width - 6, 10) });
      x += width;
    });

    doc.y = y + rowHeight;
  };

  doc.x = doc.page.margins.left;
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#000000").text(section.title);
  doc.moveDown(0.3);

  drawRow(section.headers, true);
  for (const row of section.rows) drawRow(row, false);

  doc.moveDown(0.7);
}

function pdfFile(
  filename: string,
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
        contentType: "application/pdf",
        body: Buffer.concat(chunks),
      }),
    );
    doc.on("error", reject);

    doc.font("Helvetica-Bold").fontSize(18).text(title);
    doc.moveDown(0.5);
    doc.font("Helvetica").fontSize(10);

    for (const item of summary) {
      doc.text(`${item.label}: ${item.value === null ? "-" : item.value}`);
    }

    doc.moveDown();

    for (const section of sections) drawTable(doc, section);

    doc.end();
  });
}

function buildFile(
  filename: string,
  title: string,
  summary: SummaryItem[],
  sections: TableSection[],
  format: ExportFormat,
): Promise<ReportFile> | ReportFile {
  return format === "csv"
    ? csvFile(filename, summary, sections)
    : pdfFile(filename, title, summary, sections);
}

export function buildMemorizationExport(
  data: MemorizationExportData,
  format: ExportFormat,
): Promise<ReportFile> | ReportFile {
  const label = periodLabel(data.period);
  const summary: SummaryItem[] = [
    { label: "Period", value: label },
    {
      label: "Group filter",
      value:
        data.groupName ??
        (data.groupId !== undefined ? `#${data.groupId}` : "All groups"),
    },
    {
      label: "Student filter",
      value:
        data.studentName ??
        (data.studentId !== undefined ? `#${data.studentId}` : "All students"),
    },
    { label: "Total students", value: data.summary.totalStudents },
    { label: "New sessions", value: data.summary.totalNewSessions },
    { label: "Revision sessions", value: data.summary.totalRevisionSessions },
    {
      label: "Total sessions",
      value: data.summary.totalNewSessions + data.summary.totalRevisionSessions,
    },
    { label: "Total recorded verses", value: data.summary.totalRecordedVerses },
    { label: "Average evaluation", value: formatEvaluation(data.summary.averageEvaluation) },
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
    record.type,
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
    `memorization-report-${label}.${format}`,
    "Memorization Report",
    summary,
    [
      {
        title: "Per-student summary",
        headers: [
          "Student",
          "Group",
          "New",
          "Revision",
          "Total",
          "Verses",
          "Avg evaluation",
        ],
        rows: studentRows,
        weights: [2.4, 1.8, 0.8, 0.9, 0.8, 0.8, 1.1],
      },
      {
        title: "Session details",
        headers: [
          "Date",
          "Student",
          "Group",
          "Type",
          "Surah range",
          "Verses",
          "Evaluation",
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
    { label: "Period", value: label },
    {
      label: "Group filter",
      value:
        data.groupName ??
        (data.groupId !== undefined ? `#${data.groupId}` : "All groups"),
    },
    {
      label: "Student filter",
      value:
        data.studentName ??
        (data.studentId !== undefined ? `#${data.studentId}` : "All students"),
    },
    { label: "Total students", value: data.summary.totalStudents },
    { label: "Total sessions", value: data.summary.totalSessions },
    { label: "Present", value: data.summary.present },
    { label: "Absent", value: data.summary.absent },
    { label: "Late", value: data.summary.late },
    { label: "Excused", value: data.summary.excused },
    { label: "Attended", value: data.summary.present + data.summary.late },
    { label: "Attendance rate", value: formatRate(data.summary.attendanceRate) },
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
    `attendance-report-${label}.${format}`,
    "Attendance Report",
    summary,
    [
      {
        title: "Per-student summary",
        headers: [
          "Student",
          "Group",
          "Sessions",
          "Present",
          "Absent",
          "Late",
          "Excused",
          "Attended",
          "Rate",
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
    { label: "Period", value: label },
    { label: "Currency", value: data.summary.currency },
    { label: "Total income (minor units)", value: data.summary.totalIncomeMinor },
    { label: "Total payments", value: data.summary.totalPayments },
    { label: "Students who paid", value: data.summary.totalStudents },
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
    `income-report-${label}.${format}`,
    "Income Report",
    summary,
    [
      {
        title: "Monthly breakdown",
        headers: ["Month", "Payments", "Amount (minor units)", "Share"],
        rows: monthlyRows,
        weights: [1.2, 1, 1.4, 0.8],
      },
      {
        title: "Per-student breakdown",
        headers: ["Student", "Group", "Payments", "Total (minor units)", "Last payment"],
        rows: studentRows,
        weights: [2.4, 1.8, 0.9, 1.3, 1.1],
      },
    ],
    format,
  );
}
