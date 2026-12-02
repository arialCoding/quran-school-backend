import { z } from "zod";
import { isoDateFilterSchema, isoDateSchema, listQuerySchema, nameSchema, phoneSchema } from "../../shared/utils/schemas";

const schoolLevel = z.string().trim().min(1).max(50);
const initialMemorization = z.string().trim().min(1).max(500);

export const createStudentSchema = z
  .object({
    firstName: nameSchema,
    lastName: nameSchema,
    dateOfBirth: isoDateSchema,
    guardianPhone: phoneSchema.nullable().optional(),
    schoolLevel: schoolLevel.nullable().optional(),
    initialMemorization: initialMemorization.nullable().optional(),
  })
  .strict();

export const updateStudentSchema = z
  .object({
    firstName: nameSchema.optional(),
    lastName: nameSchema.optional(),
    dateOfBirth: isoDateSchema.optional(),
    guardianPhone: phoneSchema.nullable().optional(),
    schoolLevel: schoolLevel.nullable().optional(),
    initialMemorization: initialMemorization.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

export const listStudentsQuerySchema = listQuerySchema.extend({
  groupId: z.coerce.number().int().positive().optional(),
  isArchived: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export const studentOverviewQuerySchema = listStudentsQuerySchema.extend({
  date: isoDateFilterSchema.optional(),
});

export const studentOptionsQuerySchema = listQuerySchema
  .pick({ search: true })
  .extend({
    groupId: z.coerce.number().int().positive().optional(),
    isArchived: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  });

export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type ListStudentsQuery = z.infer<typeof listStudentsQuerySchema>;
export type StudentOverviewQuery = z.infer<typeof studentOverviewQuerySchema>;
export type StudentOptionsQuery = z.infer<typeof studentOptionsQuerySchema>;
