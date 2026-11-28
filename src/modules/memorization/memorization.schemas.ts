import { z } from "zod";
import { idSchema, isoDateFilterSchema, isoDateSchema, listQuerySchema } from "../../shared/utils/schemas";

const recordType = z.enum(["NEW", "REVISION"]);
const surahNumber = z.number().int().min(1).max(114);
const verseNumber = z.number().int().min(1).max(286);
const evaluation = z.number().int().min(1).max(5);
const notes = z.string().trim().max(2000);

const dateRange = {
  from: isoDateFilterSchema.optional(),
  to: isoDateFilterSchema.optional(),
};

const validDateRange = (value: { from?: string; to?: string }) =>
  !value.from || !value.to || value.from <= value.to;

const dateRangeError = { message: "from must not be after to", path: ["from"] };

export const createMemorizationSchema = z
  .object({
    studentId: idSchema,
    groupId: idSchema,
    teacherId: idSchema.optional(),
    type: recordType,
    startSurahNumber: surahNumber,
    startVerse: verseNumber,
    endSurahNumber: surahNumber,
    endVerse: verseNumber,
    evaluation: evaluation.nullable().optional(),
    notes: notes.nullable().optional(),
    sessionDate: isoDateSchema,
  })
  .strict();

export const updateMemorizationSchema = z
  .object({
    type: recordType.optional(),
    startSurahNumber: surahNumber.optional(),
    startVerse: verseNumber.optional(),
    endSurahNumber: surahNumber.optional(),
    endVerse: verseNumber.optional(),
    evaluation: evaluation.nullable().optional(),
    notes: notes.nullable().optional(),
    sessionDate: isoDateSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const listMemorizationQuerySchema = listQuerySchema
  .extend({
    studentId: z.coerce.number().int().positive().optional(),
    groupId: z.coerce.number().int().positive().optional(),
    type: recordType.optional(),
    ...dateRange,
  })
  .refine(validDateRange, dateRangeError);

export const studentMemorizationQuerySchema = listQuerySchema
  .extend({
    type: recordType.optional(),
    ...dateRange,
  })
  .refine(validDateRange, dateRangeError);

export const groupMemorizationQuerySchema = listQuerySchema
  .extend({
    studentId: z.coerce.number().int().positive().optional(),
    type: recordType.optional(),
    ...dateRange,
  })
  .refine(validDateRange, dateRangeError);

export const progressQuerySchema = z
  .object({
    ...dateRange,
  })
  .refine(validDateRange, dateRangeError);

export type CreateMemorizationInput = z.infer<typeof createMemorizationSchema>;
export type UpdateMemorizationInput = z.infer<typeof updateMemorizationSchema>;
export type ListMemorizationQuery = z.infer<typeof listMemorizationQuerySchema>;
export type StudentMemorizationQuery = z.infer<typeof studentMemorizationQuerySchema>;
export type GroupMemorizationQuery = z.infer<typeof groupMemorizationQuerySchema>;
export type ProgressQuery = z.infer<typeof progressQuerySchema>;