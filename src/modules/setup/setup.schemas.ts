import { z } from "zod";
import { passwordSchema, usernameSchema } from "../auth/auth.schemas";
import { phoneSchema } from "../../shared/utils/schemas";

// Empty strings from optional form fields are stored as NULL.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const schoolInfoSchema = z.object({
  name: z.string().trim().min(2, "School name must be at least 2 characters").max(120),
  directorName: optionalText(80),
  phone: z
    .union([z.literal(""), phoneSchema])
    .optional()
    .transform((v) => (v ? v : null)),
  address: optionalText(200),
});

export const schoolUpdateSchema = schoolInfoSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const initialSetupSchema = z.object({
  admin: z.object({
    username: usernameSchema,
    password: passwordSchema,
  }),
  school: schoolInfoSchema,
});

export type SchoolInfoInput = z.infer<typeof schoolInfoSchema>;
export type SchoolUpdateInput = z.infer<typeof schoolUpdateSchema>;
export type InitialSetupInput = z.infer<typeof initialSetupSchema>;
