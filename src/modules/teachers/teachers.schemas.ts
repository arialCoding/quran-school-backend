import { z } from "zod";
import { isoDateSchema } from "../../shared/utils/schemas";
import { passwordSchema, usernameSchema } from "../auth/auth.schemas";

const name = z.string().trim().min(1).max(50);
const phone = z.string().trim().regex(/^\+?[0-9\s-]{6,20}$/, "Invalid phone number");
const email = z.string().trim().toLowerCase().email().max(254);
const profession = z.string().trim().min(1).max(100);

export const createTeacherSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    firstName: name,
    lastName: name,
    dateOfBirth: isoDateSchema.nullable().optional(),
    phone: phone.nullable().optional(),
    email: email.nullable().optional(),
    profession: profession.nullable().optional(),
  })
  .strict();

export const updateTeacherSchema = z
  .object({
    firstName: name.optional(),
    lastName: name.optional(),
    dateOfBirth: isoDateSchema.nullable().optional(),
    phone: phone.nullable().optional(),
    email: email.nullable().optional(),
    profession: profession.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

export const resetPasswordSchema = z.object({ newPassword: passwordSchema }).strict();

export type CreateTeacherInput = z.infer<typeof createTeacherSchema>;
export type UpdateTeacherInput = z.infer<typeof updateTeacherSchema>;