import type { ReportSchool } from "./reports.document";
import type {
  AttendanceDetailRecord,
  IncomeStudentRow,
  MemorizationDetailRecord,
  MonthlyIncomeRow,
} from "./reports.repository";

export interface ReportPeriod {
  month: number;
  year: number;
}

export interface MemorizationSummary {
  totalNewSessions: number;
  totalRevisionSessions: number;
  totalRecordedVerses: number;
  totalStudents: number;
  averageEvaluation: number | null;
}

export interface MemorizationStudentRow {
  studentId: number;
  firstName: string;
  lastName: string;
  groupName: string;
  newSessions: number;
  revisionSessions: number;
  totalSessions: number;
  recordedVerses: number;
  averageEvaluation: number | null;
}

export interface MemorizationExportData {
  period: ReportPeriod;
  school?: ReportSchool;
  groupId?: number;
  groupName?: string;
  studentId?: number;
  studentName?: string;
  summary: MemorizationSummary;
  students: MemorizationStudentRow[];
  records: MemorizationDetailRecord[];
}

export interface AttendanceSummary {
  totalSessions: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendanceRate: number;
  totalStudents: number;
}

export interface AttendanceStudentRow {
  studentId: number;
  firstName: string;
  lastName: string;
  groupName: string;
  sessions: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attended: number;
  attendanceRate: number;
}

export interface AttendanceExportData {
  period: ReportPeriod;
  school?: ReportSchool;
  groupId?: number;
  groupName?: string;
  studentId?: number;
  studentName?: string;
  summary: AttendanceSummary;
  students: AttendanceStudentRow[];
}

export interface IncomeSummary {
  year: number;
  month?: number;
  totalIncomeMinor: number;
  currency: string;
  totalPayments: number;
  totalStudents: number;
}

export interface IncomeExportData {
  school?: ReportSchool;
  summary: IncomeSummary;
  monthly: MonthlyIncomeRow[];
  students: IncomeStudentRow[];
}

export type { AttendanceDetailRecord, IncomeStudentRow, MemorizationDetailRecord };
