import { z } from "zod";

const monthSchema = z.coerce.number().int().min(1).max(12);
const yearSchema = z.coerce.number().int().min(1900).max(9999);

const reportFilters = {
  studentId: z.coerce.number().int().positive().optional(),
  groupId: z.coerce.number().int().positive().optional(),
  month: monthSchema.optional(),
  year: yearSchema.optional(),
};

const exportFormat = z.enum(["pdf", "csv"]).default("pdf");

export const memorizationReportQuerySchema = z.object(reportFilters);

export const attendanceReportQuerySchema = z.object(reportFilters);

export const incomeReportQuerySchema = z.object({
  year: yearSchema.optional(),
  month: monthSchema.optional(),
});

export const memorizationExportQuerySchema = memorizationReportQuerySchema.extend({
  format: exportFormat,
});

export const attendanceExportQuerySchema = attendanceReportQuerySchema.extend({
  format: exportFormat,
});

export const incomeExportQuerySchema = incomeReportQuerySchema.extend({
  format: exportFormat,
});

export type MemorizationReportQuery = z.infer<typeof memorizationReportQuerySchema>;
export type AttendanceReportQuery = z.infer<typeof attendanceReportQuerySchema>;
export type IncomeReportQuery = z.infer<typeof incomeReportQuerySchema>;
export type MemorizationExportQuery = z.infer<typeof memorizationExportQuerySchema>;
export type AttendanceExportQuery = z.infer<typeof attendanceExportQuerySchema>;
export type IncomeExportQuery = z.infer<typeof incomeExportQuerySchema>;
