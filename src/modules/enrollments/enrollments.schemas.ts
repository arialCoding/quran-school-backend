import { z } from "zod";
import { idSchema, isoDateSchema } from "../../shared/utils/schemas";

export const enrollSchema = z
  .object({ studentId: idSchema, groupId: idSchema, startDate: isoDateSchema.optional() })
  .strict();

export const enrollInGroupSchema = z
  .object({ studentId: idSchema, startDate: isoDateSchema.optional() })
  .strict();

export const endEnrollmentSchema = z.object({ endDate: isoDateSchema.optional() }).strict();

export const transferSchema = z
  .object({ groupId: idSchema, date: isoDateSchema.optional() })
  .strict();

export type EnrollInput = z.infer<typeof enrollSchema>;
export type EnrollInGroupInput = z.infer<typeof enrollInGroupSchema>;
export type EndEnrollmentInput = z.infer<typeof endEnrollmentSchema>;
export type TransferInput = z.infer<typeof transferSchema>;