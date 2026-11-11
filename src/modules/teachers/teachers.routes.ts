import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { authorize } from "../../middleware/authorize";
import { validate } from "../../middleware/validate";
import { idParamSchema, listQuerySchema } from "../../shared/utils/schemas";
import { createTeacherController } from "./teachers.controller";
import {
  createTeacherSchema,
  resetPasswordSchema,
  updateTeacherSchema,
} from "./teachers.schemas";
import { createTeacherService } from "./teachers.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createTeacherRouter({ db, authenticate }: Deps): Router {
  const controller = createTeacherController(createTeacherService(db));
  const idParam = validate(idParamSchema, "params");

  const router = Router();
  router.use(authenticate, authorize("ADMIN")); // every teacher endpoint is admin-only

  router.post("/", validate(createTeacherSchema), controller.create);
  router.get("/", validate(listQuerySchema, "query"), controller.list);
  router.get("/:id", idParam, controller.get);
  router.get("/:id/groups", idParam, controller.groups);
  router.patch("/:id", idParam, validate(updateTeacherSchema), controller.update);
  router.patch("/:id/deactivate", idParam, controller.deactivate);
  router.post("/:id/reset-password", idParam, validate(resetPasswordSchema), controller.resetPassword);
  return router;
}