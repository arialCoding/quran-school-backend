import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type { CreateGroupInput, ListGroupsQuery, UpdateGroupInput } from "./groups.schemas";
import type { GroupService } from "./groups.service";

const idOf = (req: Request) => Number(req.params.id);

export function createGroupController(service: GroupService) {
  return {
    create: asyncHandler(async (req, res) => {
      const group = service.create(getAuth(req).userId, req.body as CreateGroupInput);
      sendSuccess(res, group, { status: 201, message: "Group created successfully" });
    }),

    list: asyncHandler(async (req, res) => {
      sendSuccess(res, service.list(getAuth(req), req.query as unknown as ListGroupsQuery));
    }),

    get: asyncHandler(async (req, res) => {
      sendSuccess(res, service.get(getAuth(req), idOf(req)));
    }),

    update: asyncHandler(async (req, res) => {
      const group = service.update(getAuth(req).userId, idOf(req), req.body as UpdateGroupInput);
      sendSuccess(res, group, { message: "Group updated successfully" });
    }),

    deactivate: asyncHandler(async (req, res) => {
      const group = service.deactivate(getAuth(req).userId, idOf(req));
      sendSuccess(res, group, { message: "Group deactivated successfully" });
    }),

    assignTeacher: asyncHandler(async (req, res) => {
      const { teacherId } = req.body as { teacherId: number };
      const group = service.assignTeacher(getAuth(req).userId, idOf(req), teacherId);
      sendSuccess(res, group, { status: 201, message: "Teacher assigned successfully" });
    }),

    removeTeacher: asyncHandler(async (req, res) => {
      service.removeTeacher(getAuth(req).userId, idOf(req), Number(req.params.teacherId));
      res.status(204).send();
    }),
  };
}