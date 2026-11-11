import { z } from "zod";
import { listQuerySchema } from "../../shared/utils/schemas";

const name = z.string().trim().min(1).max(100);
const age = z.number().int().min(0).max(120);
const capacity = z.number().int().positive();

export const createGroupSchema = z
  .object({
    name,
    minAge: age,
    maxAge: age,
    maxCapacity: capacity.default(30),
  })
  .strict()
  .refine((v) => v.minAge <= v.maxAge, {
    message: "minAge must not exceed maxAge",
    path: ["minAge"],
  });

export const updateGroupSchema = z
  .object({
    name: name.optional(),
    minAge: age.optional(),
    maxAge: age.optional(),
    maxCapacity: capacity.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" })
  .refine((v) => v.minAge === undefined || v.maxAge === undefined || v.minAge <= v.maxAge, {
    message: "minAge must not exceed maxAge",
    path: ["minAge"],
  });

export const listGroupsQuerySchema = listQuerySchema.extend({
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export const assignTeacherSchema = z
  .object({ teacherId: z.number().int().positive() })
  .strict();

export const groupTeacherParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  teacherId: z.coerce.number().int().positive(),
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;
export type ListGroupsQuery = z.infer<typeof listGroupsQuerySchema>;