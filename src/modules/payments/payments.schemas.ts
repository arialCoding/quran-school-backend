import { z } from "zod";
import { idSchema, isoDateSchema, listQuerySchema } from "../../shared/utils/schemas";

const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Invalid date");

const currencySchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO 4217 code");

const notesSchema = z.string().trim().max(1000);

const dateRange = {
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
};

const validDateRange = (value: { from?: string; to?: string }) =>
  !value.from || !value.to || value.from <= value.to;

const dateRangeError = { message: "from must not be after to", path: ["from"] };

export const createPaymentSchema = z
  .object({
    studentId: idSchema,
    amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    currency: currencySchema.optional(),
    paymentDate: isoDateSchema,
    periodStart: calendarDateSchema,
    periodEnd: calendarDateSchema,
    notes: notesSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => value.periodStart <= value.periodEnd, {
    message: "periodStart must not be after periodEnd",
    path: ["periodStart"],
  });

export const listPaymentsQuerySchema = listQuerySchema
  .extend({
    studentId: z.coerce.number().int().positive().optional(),
    ...dateRange,
  })
  .refine(validDateRange, dateRangeError);

export const studentPaymentsQuerySchema = listQuerySchema
  .extend(dateRange)
  .refine(validDateRange, dateRangeError);

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
export type StudentPaymentsQuery = z.infer<typeof studentPaymentsQuerySchema>;