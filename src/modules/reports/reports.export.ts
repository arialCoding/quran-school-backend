import { countVerses } from "../../shared/quran";
import type {
  ReportDocument,
  ReportMetaItem,
  SummaryItem,
  TableSection,
} from "./reports.document";
import { renderReportFooterTemplate, renderReportHtml } from "./reports.html";
import { puppeteerPdfRenderer, type PdfRenderer } from "./reports.pdf";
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

const pad = (value: number) => String(value).padStart(2, "0");
const periodLabel = (period: { year: number; month: number }) =>
  `${period.year}-${pad(period.month)}`;

const formatRate = (value: number) => `${value}%`;
const formatEvaluation = (value: number | null) =>
  value === null ? "-" : String(value);

function generatedAt(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function groupLabel(data: { groupName?: string; groupId?: number }): string {
  return data.groupName ?? (data.groupId !== undefined ? `#${data.groupId}` : "جميع المجموعات");
}

function studentLabel(data: { studentName?: string; studentId?: number }): string {
  return data.studentName ?? (data.studentId !== undefined ? `#${data.studentId}` : "جميع الطلاب");
}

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
    lines.push(section.columns.map((column) => column.header));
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

async function pdfFile(
  filename: string,
  fallbackFilename: string,
  document: ReportDocument,
  renderer: PdfRenderer,
): Promise<ReportFile> {
  const body = await renderer.render(
    renderReportHtml(document),
    renderReportFooterTemplate(document),
  );
  return {
    filename,
    fallbackFilename,
    contentType: "application/pdf",
    body,
  };
}

function buildFile(
  filename: string,
  fallbackFilename: string,
  document: ReportDocument,
  format: ExportFormat,
  renderer: PdfRenderer,
): Promise<ReportFile> | ReportFile {
  return format === "csv"
    ? csvFile(filename, fallbackFilename, document.summary, document.sections)
    : pdfFile(filename, fallbackFilename, document, renderer);
}

function metaForScope(
  period: string,
  data: { groupId?: number; groupName?: string; studentId?: number; studentName?: string },
): ReportMetaItem[] {
  return [
    { label: "الفترة", value: period },
    { label: "المجموعة", value: groupLabel(data) },
    { label: "الطالب", value: studentLabel(data) },
  ];
}

export function buildMemorizationExport(
  data: MemorizationExportData,
  format: ExportFormat,
  renderer: PdfRenderer = puppeteerPdfRenderer,
): Promise<ReportFile> | ReportFile {
  const label = periodLabel(data.period);
  const summary: SummaryItem[] = [
    { label: "الفترة", value: label },
    { label: "المجموعة", value: groupLabel(data) },
    { label: "الطالب", value: studentLabel(data) },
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

  const document: ReportDocument = {
    title: "تقرير الحفظ والمراجعة",
    meta: metaForScope(label, data),
    generatedAt: generatedAt(),
    school: data.school,
    summary,
    sections: [
      {
        title: "ملخص حسب الطالب",
        columns: [
          { header: "الطالب", weight: 2.4 },
          { header: "المجموعة", weight: 1.8 },
          { header: "حفظ جديد", weight: 0.8, format: "number" },
          { header: "مراجعة", weight: 0.9, format: "number" },
          { header: "الإجمالي", weight: 0.8, format: "number" },
          { header: "الآيات", weight: 0.8, format: "number" },
          { header: "متوسط التقييم", weight: 1.1, format: "number" },
        ],
        rows: studentRows,
      },
      {
        title: "تفاصيل الجلسات",
        columns: [
          { header: "التاريخ", weight: 1.2, format: "ltr" },
          { header: "الطالب", weight: 2.2 },
          { header: "المجموعة", weight: 1.6 },
          { header: "النوع", weight: 0.9 },
          { header: "نطاق السور", weight: 1.5, format: "ltr" },
          { header: "الآيات", weight: 0.7, format: "number" },
          { header: "التقييم", weight: 0.9, format: "number" },
        ],
        rows: recordRows,
      },
    ],
  };

  return buildFile(
    `تقرير-الحفظ-${label}.${format}`,
    `memorization-report-${label}.${format}`,
    document,
    format,
    renderer,
  );
}

export function buildAttendanceExport(
  data: AttendanceExportData,
  format: ExportFormat,
  renderer: PdfRenderer = puppeteerPdfRenderer,
): Promise<ReportFile> | ReportFile {
  const label = periodLabel(data.period);
  const summary: SummaryItem[] = [
    { label: "الفترة", value: label },
    { label: "المجموعة", value: groupLabel(data) },
    { label: "الطالب", value: studentLabel(data) },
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

  const document: ReportDocument = {
    title: "تقرير الحضور",
    meta: metaForScope(label, data),
    generatedAt: generatedAt(),
    school: data.school,
    summary,
    sections: [
      {
        title: "ملخص حسب الطالب",
        columns: [
          { header: "الطالب", weight: 2.4 },
          { header: "المجموعة", weight: 1.7 },
          { header: "الجلسات", weight: 0.9, format: "number" },
          { header: "حاضر", weight: 0.9, format: "number" },
          { header: "غائب", weight: 0.9, format: "number" },
          { header: "متأخر", weight: 0.8, format: "number" },
          { header: "بعذر", weight: 0.9, format: "number" },
          { header: "إجمالي الحضور", weight: 0.9, format: "number" },
          { header: "النسبة", weight: 0.8, format: "number" },
        ],
        rows,
      },
    ],
  };

  return buildFile(
    `تقرير-الحضور-${label}.${format}`,
    `attendance-report-${label}.${format}`,
    document,
    format,
    renderer,
  );
}

export function buildIncomeExport(
  data: IncomeExportData,
  format: ExportFormat,
  renderer: PdfRenderer = puppeteerPdfRenderer,
): Promise<ReportFile> | ReportFile {
  const label =
    data.summary.month !== undefined
      ? `${data.summary.year}-${pad(data.summary.month)}`
      : String(data.summary.year);
  const toCurrencyUnits = (amountMinor: number) => amountMinor / 100;
  const currency = data.summary.currency;
  const summary: SummaryItem[] = [
    { label: "الفترة", value: label },
    { label: "العملة", value: currency },
    {
      label: `إجمالي الإيرادات (${currency})`,
      value: toCurrencyUnits(data.summary.totalIncomeMinor),
    },
    { label: "عدد الدفعات", value: data.summary.totalPayments },
    { label: "عدد الطلاب الذين سددوا", value: data.summary.totalStudents },
  ];

  const total = data.summary.totalIncomeMinor;
  const monthlyRows = data.monthly.map((row) => [
    `${data.summary.year}-${pad(row.month)}`,
    row.paymentCount,
    toCurrencyUnits(row.amountMinor),
    total === 0 ? "0%" : formatRate(Math.round((row.amountMinor / total) * 10000) / 100),
  ]);

  const studentRows = data.students.map((student) => [
    `${student.firstName} ${student.lastName}`,
    student.groupName ?? "-",
    student.paymentCount,
    toCurrencyUnits(student.totalIncomeMinor),
    student.lastPaymentDate,
  ]);

  const document: ReportDocument = {
    title: "تقرير الإيرادات",
    meta: [
      { label: "الفترة", value: label },
      { label: "العملة", value: currency },
    ],
    generatedAt: generatedAt(),
    school: data.school,
    summary,
    sections: [
      {
        title: "التفصيل الشهري",
        columns: [
          { header: "الشهر", weight: 1.2, format: "ltr" },
          { header: "عدد الدفعات", weight: 1, format: "number" },
          { header: `المبلغ (${currency})`, weight: 1.4, format: "number" },
          { header: "النسبة", weight: 0.8, format: "number" },
        ],
        rows: monthlyRows,
      },
      {
        title: "التفصيل حسب الطالب",
        columns: [
          { header: "الطالب", weight: 2.4 },
          { header: "المجموعة", weight: 1.8 },
          { header: "عدد الدفعات", weight: 0.9, format: "number" },
          { header: `الإجمالي (${currency})`, weight: 1.3, format: "number" },
          { header: "آخر دفعة", weight: 1.1, format: "ltr" },
        ],
        rows: studentRows,
      },
    ],
  };

  return buildFile(
    `تقرير-الإيرادات-${label}.${format}`,
    `income-report-${label}.${format}`,
    document,
    format,
    renderer,
  );
}
