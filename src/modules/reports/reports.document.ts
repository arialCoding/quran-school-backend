/** Renderer-agnostic model shared by the CSV and PDF report writers. */

export interface SummaryItem {
  label: string;
  value: string | number | null;
}

export type TableCellFormat = "text" | "number" | "ltr";

export interface TableColumn {
  header: string;
  /** Relative column width. Converted to percentages by the renderer. */
  weight: number;
  format?: TableCellFormat;
}

export interface TableSection {
  title: string;
  columns: TableColumn[];
  rows: Array<Array<string | number | null>>;
}

export interface ReportMetaItem {
  label: string;
  value: string;
}

export interface ReportSchool {
  name: string;
  directorName: string | null;
  phone: string | null;
  address: string | null;
}

export interface ReportDocument {
  title: string;
  /** Filter / period information shown directly under the title. */
  meta: ReportMetaItem[];
  generatedAt: string;
  school?: ReportSchool;
  summary: SummaryItem[];
  sections: TableSection[];
}
