import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { authorize } from "../../middleware/authorize";
import { validate } from "../../middleware/validate";
import { idParamSchema } from "../../shared/utils/schemas";
import { createGroupController } from "./groups.controller";
import {
  assignTeacherSchema,
  createGroupSchema,
  groupTeacherParamsSchema,
  listGroupsQuerySchema,
  updateGroupSchema,
} from "./groups.schemas";
import { createGroupService } from "./groups.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createGroupRouter({ db, authenticate }: Deps): Router {
  const controller = createGroupController(createGroupService(db));
  const idParam = validate(idParamSchema, "params");
  const adminOnly = authorize("ADMIN");

  const router = Router();
  router.use(authenticate);

  // Admin and teachers (teachers only ever see their assigned groups)
  router.get("/", validate(listGroupsQuerySchema, "query"), controller.list);
  router.get("/:id", idParam, controller.get);

  // Admin only. Authorization runs before validation so teachers get 403, not 400.
  router.post("/", adminOnly, validate(createGroupSchema), controller.create);
  router.patch("/:id", adminOnly, idParam, validate(updateGroupSchema), controller.update);
  router.patch("/:id/deactivate", adminOnly, idParam, controller.deactivate);
  router.post("/:id/teachers", adminOnly, idParam, validate(assignTeacherSchema), controller.assignTeacher);
  router.delete(
    "/:id/teachers/:teacherId",
    adminOnly,
    validate(groupTeacherParamsSchema, "params"),
    controller.removeTeacher,
  );
  return router;
}