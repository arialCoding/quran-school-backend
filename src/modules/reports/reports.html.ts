import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { env } from "../../config/env";
import type {
  ReportDocument,
  SummaryItem,
  TableCellFormat,
  TableColumn,
  TableSection,
} from "./reports.document";

function fontPath(filename: string): string {
  const candidates = [
    env.REPORT_FONTS_DIR && path.join(env.REPORT_FONTS_DIR, filename),
    path.resolve(__dirname, "../../../assets/fonts", filename),
    path.resolve(__dirname, "../../../../assets/fonts", filename),
    path.resolve(process.cwd(), "assets/fonts", filename),
  ].filter((value): value is string => Boolean(value));
  const resolved = candidates.find(existsSync);
  if (!resolved) {
    throw new Error(
      `Arabic report font not found: ${filename}. Looked in:\n${candidates
        .map((candidate) => `  - ${candidate}`)
        .join("\n")}`,
    );
  }
  return resolved;
}

// Loaded once per process. Chromium gets the fonts through data URIs so the
// generated document does not depend on fonts installed on the host.
const reportRegularFontBase64 = readFileSync(fontPath("Amiri-Regular.ttf")).toString("base64");
const reportBoldFontBase64 = readFileSync(fontPath("Amiri-Bold.ttf")).toString("base64");
const REPORT_FONT_FAMILY = "'Report Arabic', 'DejaVu Sans', sans-serif";

const numberFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const LTR_VALUE = /^[A-Za-z0-9\s.,%+\-/:()]+$/;

export function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fontFaceCss(): string {
  return `@font-face { font-family: 'Report Arabic'; font-style: normal; font-weight: 400; font-display: block; src: url(data:font/ttf;base64,${reportRegularFontBase64}) format('truetype'); }
@font-face { font-family: 'Report Arabic'; font-style: normal; font-weight: 700; font-display: block; src: url(data:font/ttf;base64,${reportBoldFontBase64}) format('truetype'); }`;
}

function isLtrValue(value: string | number): boolean {
  if (typeof value === "number") return true;
  const trimmed = value.trim();
  return trimmed.length > 0 && LTR_VALUE.test(trimmed);
}

function renderDisplayValue(value: string | number | null): string {
  if (value === null) return "-";
  if (typeof value === "number") return numberFormatter.format(value);
  return escapeHtml(value);
}

function renderValue(value: string | number | null, forceLtr = false): string {
  const text = renderDisplayValue(value);
  if (forceLtr || (value !== null && isLtrValue(value))) {
    return `<span class="ltr" dir="ltr">${text}</span>`;
  }
  return text;
}

function renderSummaryCard(item: SummaryItem): string {
  return `<div class="summary-card">
    <div class="summary-label">${escapeHtml(item.label)}</div>
    <div class="summary-value${item.value === null ? " is-empty" : ""}">${renderValue(item.value)}</div>
  </div>`;
}

function alignmentFor(format: TableCellFormat | undefined): "center" | "start" {
  return format === "number" || format === "ltr" ? "center" : "start";
}

function renderCell(value: string | number | null, column: TableColumn): string {
  const align = alignmentFor(column.format);
  const text = renderValue(value, column.format === "number" || column.format === "ltr");
  return `<td class="align-${align}">${text}</td>`;
}

function renderSection(section: TableSection): string {
  const totalWeight = section.columns.reduce((sum, column) => sum + column.weight, 0);
  const safeTotal = totalWeight > 0 ? totalWeight : section.columns.length || 1;

  const colgroup = section.columns
    .map(
      (column) =>
        `<col style="width:${((column.weight / safeTotal) * 100).toFixed(3)}%">`,
    )
    .join("");

  const headers = section.columns
    .map(
      (column) =>
        `<th scope="col" class="align-${alignmentFor(column.format)}">${escapeHtml(column.header)}</th>`,
    )
    .join("");

  const rows =
    section.rows.length === 0
      ? `<tr><td class="empty" colspan="${section.columns.length}">لا توجد بيانات للفترة المحددة.</td></tr>`
      : section.rows
          .map(
            (row) =>
              `<tr>${section.columns
                .map((column, index) => renderCell(row[index] ?? null, column))
                .join("")}</tr>`,
          )
          .join("");

  return `<section class="report-section">
    <h2>${escapeHtml(section.title)}</h2>
    <table>
      <colgroup>${colgroup}</colgroup>
      <thead><tr>${headers}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
}

function renderSchoolBlock(document: ReportDocument): string {
  if (!document.school) return "";
  const details = [
    document.school.address,
    document.school.phone ? `الهاتف: ${document.school.phone}` : null,
    document.school.directorName ? `المدير: ${document.school.directorName}` : null,
  ].filter((value): value is string => Boolean(value));

  return `<div class="school-block">
    <div class="school-name">${escapeHtml(document.school.name)}</div>
    ${details.length > 0 ? `<div class="school-details">${details.map(escapeHtml).join(" • ")}</div>` : ""}
  </div>`;
}

function renderMeta(document: ReportDocument): string {
  if (document.meta.length === 0) return "";
  return `<div class="report-meta">${document.meta
    .map(
      (item) =>
        `<span class="meta-item"><span class="meta-label">${escapeHtml(item.label)}:</span> <span class="meta-value">${renderValue(item.value)}</span></span>`,
    )
    .join("")}</div>`;
}

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: ${REPORT_FONT_FAMILY};
    color: #1f2937;
    font-size: 10pt;
    line-height: 1.55;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .report-header {
    border-bottom: 2.5pt solid #0f766e;
    padding-bottom: 5mm;
    margin-bottom: 6mm;
  }
  .header-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8mm;
  }
  .school-block { text-align: right; }
  .school-name {
    font-size: 12pt;
    font-weight: 700;
    color: #0f766e;
  }
  .school-details {
    margin-top: 1mm;
    color: #64748b;
    font-size: 8.5pt;
  }
  .generated {
    color: #64748b;
    font-size: 8.5pt;
    white-space: nowrap;
    padding-top: 1.5mm;
  }
  h1 {
    margin: 5mm 0 2mm;
    font-size: 20pt;
    line-height: 1.3;
    font-weight: 700;
    color: #0f172a;
  }
  .report-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 1.5mm 5mm;
    color: #475569;
    font-size: 9pt;
  }
  .meta-item { display: inline-flex; align-items: baseline; gap: 1mm; }
  .meta-label { color: #64748b; }
  .meta-value { font-weight: 700; }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(48mm, 1fr));
    gap: 3mm;
    margin-bottom: 7mm;
  }
  .summary-card {
    border: 0.75pt solid #e2e8f0;
    border-radius: 2.5mm;
    background: #f8fafc;
    padding: 2.6mm 3mm;
    break-inside: avoid;
  }
  .summary-label {
    color: #64748b;
    font-size: 8pt;
    line-height: 1.35;
    min-height: 6mm;
  }
  .summary-value {
    margin-top: 1mm;
    color: #0f172a;
    font-size: 14pt;
    font-weight: 700;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }
  .summary-value.is-empty { color: #94a3b8; }
  .report-section { margin-top: 6mm; }
  .report-section h2 {
    margin: 0 0 2.5mm;
    padding-inline-start: 2.5mm;
    border-inline-start: 3pt solid #0f766e;
    color: #0f172a;
    font-size: 13pt;
    font-weight: 700;
    line-height: 1.3;
    break-after: avoid;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 8.5pt;
  }
  thead { display: table-header-group; }
  thead th {
    background: #0f766e;
    color: #ffffff;
    font-weight: 700;
    padding: 2.2mm 2mm;
    border: 0.5pt solid #115e59;
    line-height: 1.35;
  }
  tbody td {
    padding: 1.9mm 2mm;
    border: 0.5pt solid #e2e8f0;
    vertical-align: top;
    line-height: 1.4;
    overflow-wrap: break-word;
  }
  tbody tr:nth-child(even) td { background: #f8fafc; }
  tbody tr { break-inside: avoid; }
  .align-start { text-align: right; }
  .align-center { text-align: center; }
  .ltr { unicode-bidi: isolate; }
  td .ltr { font-variant-numeric: tabular-nums; }
  td.empty {
    padding: 6mm 2mm;
    text-align: center;
    color: #64748b;
    background: #ffffff;
  }
  .report-footer { display: none; }
`;

export function renderReportHtml(document: ReportDocument): string {
  // Scope values (period, group, student, currency) already appear in the meta
  // line, so don't repeat them as summary cards. CSV keeps the full summary.
  const metaLabels = new Set(document.meta.map((item) => item.label));
  const cards = document.summary.filter((item) => !metaLabels.has(item.label));

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(document.title)}</title>
  <style>${fontFaceCss()}${BASE_CSS}</style>
</head>
<body>
  <header class="report-header">
    <div class="header-top">
      ${renderSchoolBlock(document)}
      <div class="generated">تاريخ الإنشاء: ${renderValue(document.generatedAt, true)}</div>
    </div>
    <h1>${escapeHtml(document.title)}</h1>
    ${renderMeta(document)}
  </header>

  ${cards.length > 0 ? `<section class="summary-grid">${cards.map(renderSummaryCard).join("")}</section>` : ""}

  ${document.sections.map(renderSection).join("")}
</body>
</html>`;
}

export function renderReportFooterTemplate(document: ReportDocument): string {
  const label = document.school?.name ?? document.title;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <style>
    ${fontFaceCss()}
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    .footer {
      width: 100%;
      padding: 0 14mm;
      direction: rtl;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6mm;
      font-family: ${REPORT_FONT_FAMILY};
      color: #64748b;
      font-size: 9px;
      white-space: nowrap;
    }
    .page { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <div class="footer">
    <span>${escapeHtml(label)}</span>
    <span class="page">صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></span>
  </div>
</body>
</html>`;
}
