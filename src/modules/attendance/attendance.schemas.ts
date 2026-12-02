import { z } from "zod";
import { idSchema, isoDateFilterSchema, isoDateSchema, listQuerySchema } from "../../shared/utils/schemas";

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM in 24-hour format");

const attendanceStatus = z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]);
const notes = z.string().trim().max(1000);

const dateRange = {
  from: isoDateFilterSchema.optional(),
  to: isoDateFilterSchema.optional(),
};

const validDateRange = (value: { from?: string; to?: string }) =>
  !value.from || !value.to || value.from <= value.to;

const dateRangeError = { message: "from must not be after to", path: ["from"] };

export const createSessionSchema = z
  .object({
    groupId: idSchema,
    teacherId: idSchema.optional(),
    sessionDate: isoDateSchema,
    startTime: timeSchema.nullable().optional(),
    endTime: timeSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => (value.startTime == null) === (value.endTime == null), {
    message: "startTime and endTime must be provided together",
    path: ["startTime"],
  })
  .refine(
    (value) =>
      value.startTime == null ||
      value.endTime == null ||
      value.startTime < value.endTime,
    { message: "startTime must be before endTime", path: ["startTime"] },
  );

export const listSessionsQuerySchema = listQuerySchema
  .extend(dateRange)
  .refine(validDateRange, dateRangeError);

const attendanceRecordSchema = z
  .object({
    studentId: idSchema,
    status: attendanceStatus,
    notes: notes.nullable().optional(),
  })
  .strict();

export const recordAttendanceSchema = z
  .object({
    records: z.array(attendanceRecordSchema).min(1).max(500),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.records.map((record) => record.studentId)).size ===
      value.records.length,
    {
      message: "records must not contain duplicate studentId values",
      path: ["records"],
    },
  );

export const updateAttendanceSchema = z
  .object({
    status: attendanceStatus.optional(),
    notes: notes.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const studentAttendanceQuerySchema = listQuerySchema
  .extend({
    groupId: z.coerce.number().int().positive().optional(),
    ...dateRange,
  })
  .refine(validDateRange, dateRangeError);

export const groupAttendanceStatsQuerySchema = z
  .object(dateRange)
  .refine(validDateRange, dateRangeError);

const groupIdsSchema = z
  .string()
  .regex(/^\d+(,\d+)*$/, "groupIds must be comma-separated positive IDs")
  .transform((value) => [...new Set(value.split(",").map(Number))])
  .optional();

export const attendanceDayQuerySchema = z.object({ date: isoDateFilterSchema });

export const attendanceStatsQuerySchema = z
  .object({ from: isoDateFilterSchema, to: isoDateFilterSchema, groupIds: groupIdsSchema })
  .refine(validDateRange, dateRangeError);

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type ListSessionsQuery = z.infer<typeof listSessionsQuerySchema>;
export type RecordAttendanceInput = z.infer<typeof recordAttendanceSchema>;
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
export type StudentAttendanceQuery = z.infer<typeof studentAttendanceQuerySchema>;
export type GroupAttendanceStatsQuery = z.infer<typeof groupAttendanceStatsQuerySchema>;
export type AttendanceDayQuery = z.infer<typeof attendanceDayQuerySchema>;
export type AttendanceStatsQuery = z.infer<typeof attendanceStatsQuerySchema>;
