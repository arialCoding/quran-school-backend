import { z } from "zod";
import { passwordSchema, usernameSchema } from "../auth/auth.schemas";
import { isoDateSchema, nameSchema as name, phoneSchema as phone } from "../../shared/utils/schemas";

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