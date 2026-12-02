import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { authorize } from "../../middleware/authorize";
import { validate } from "../../middleware/validate";
import { idParamSchema } from "../../shared/utils/schemas";
import { createStudentController } from "./students.controller";
import {
  createStudentSchema,
  listStudentsQuerySchema,
  updateStudentSchema,
  studentOverviewQuerySchema,
  studentOptionsQuerySchema,
} from "./students.schemas";
import { createStudentService } from "./students.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createStudentRouter({ db, authenticate }: Deps): Router {
  const controller = createStudentController(createStudentService(db));
  const idParam = validate(idParamSchema, "params");
  const adminOnly = authorize("ADMIN");

  const router = Router();
  router.use(authenticate);

  router.post("/", adminOnly, validate(createStudentSchema), controller.create);
  router.get("/overview", validate(studentOverviewQuerySchema, "query"), controller.overview);
  router.get("/options", validate(studentOptionsQuerySchema, "query"), controller.options);
  router.get("/", validate(listStudentsQuerySchema, "query"), controller.list);
  router.get("/:id", idParam, controller.get);
  router.patch("/:id", idParam, validate(updateStudentSchema), controller.update); // teacher access enforced in the service
  router.patch("/:id/archive", adminOnly, idParam, controller.archive);
  return router;
}
