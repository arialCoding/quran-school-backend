import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type { ListQuery } from "../../shared/utils/schemas";
import type { CreateTeacherInput, UpdateTeacherInput } from "./teachers.schemas";
import type { TeacherService } from "./teachers.service";

const idOf = (req: Request) => Number(req.params.id);

export function createTeacherController(service: TeacherService) {
  return {
    create: asyncHandler(async (req, res) => {
      const teacher = await service.create(getAuth(req).userId, req.body as CreateTeacherInput);
      sendSuccess(res, teacher, { status: 201, message: "Teacher created successfully" });
    }),

    list: asyncHandler(async (req, res) => {
      sendSuccess(res, service.list(req.query as unknown as ListQuery));
    }),

    get: asyncHandler(async (req, res) => {
      sendSuccess(res, service.get(idOf(req)));
    }),

    groups: asyncHandler(async (req, res) => {
      sendSuccess(res, service.groups(idOf(req)));
    }),

    update: asyncHandler(async (req, res) => {
      const teacher = service.update(getAuth(req).userId, idOf(req), req.body as UpdateTeacherInput);
      sendSuccess(res, teacher, { message: "Teacher updated successfully" });
    }),

    deactivate: asyncHandler(async (req, res) => {
      const teacher = service.deactivate(getAuth(req).userId, idOf(req));
      sendSuccess(res, teacher, { message: "Teacher deactivated successfully" });
    }),

    resetPassword: asyncHandler(async (req, res) => {
      const { newPassword } = req.body as { newPassword: string };
      await service.resetPassword(getAuth(req).userId, idOf(req), newPassword);
      sendSuccess(res, null, { message: "Password reset successfully" });
    }),
  };
}