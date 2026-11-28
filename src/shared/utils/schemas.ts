import { z } from "zod";
import { todayDate } from "./date";

export const idSchema = z.number().int().positive();
export const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export const isoDateFilterSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Invalid date");

export type IsoDateFilter = z.infer<typeof isoDateFilterSchema>;

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s <= todayDate();
  }, "Invalid date");

export const nameSchema = z.string().trim().min(1).max(50);
export const phoneSchema = z.string().trim().regex(/^\+?[0-9\s-]{6,20}$/, "Invalid phone number");