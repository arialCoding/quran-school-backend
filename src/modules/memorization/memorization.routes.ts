import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { validate } from "../../middleware/validate";
import { idParamSchema } from "../../shared/utils/schemas";
import { createMemorizationController } from "./memorization.controller";
import {
  createMemorizationSchema,
  groupMemorizationQuerySchema,
  listMemorizationQuerySchema,
  progressQuerySchema,
  studentMemorizationQuerySchema,
  updateMemorizationSchema,
} from "./memorization.schemas";
import { createMemorizationService } from "./memorization.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createMemorizationRouter({ db, authenticate }: Deps): Router {
  const controller = createMemorizationController(createMemorizationService(db));
  const idParam = validate(idParamSchema, "params");

  const router = Router();

  // Student/group history routes
  router.get(
    "/students/:id/memorization/progress",
    authenticate,
    idParam,
    validate(progressQuerySchema, "query"),
    controller.studentProgress,
  );
  router.get(
    "/students/:id/memorization",
    authenticate,
    idParam,
    validate(studentMemorizationQuerySchema, "query"),
    controller.studentHistory,
  );
  router.get(
    "/groups/:id/memorization/progress",
    authenticate,
    idParam,
    validate(progressQuerySchema, "query"),
    controller.groupProgress,
  );
  router.get(
    "/groups/:id/memorization",
    authenticate,
    idParam,
    validate(groupMemorizationQuerySchema, "query"),
    controller.groupHistory,
  );

  // General memorization routes
  router.post(
    "/memorization",
    authenticate,
    validate(createMemorizationSchema),
    controller.create,
  );
  router.get(
    "/memorization",
    authenticate,
    validate(listMemorizationQuerySchema, "query"),
    controller.list,
  );
  router.get("/memorization/:id", authenticate, idParam, controller.get);
  router.patch(
    "/memorization/:id",
    authenticate,
    idParam,
    validate(updateMemorizationSchema),
    controller.update,
  );

  return router;
}