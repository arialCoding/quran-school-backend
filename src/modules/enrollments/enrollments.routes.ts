import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { authorize } from "../../middleware/authorize";
import { validate } from "../../middleware/validate";
import { idParamSchema, listQuerySchema } from "../../shared/utils/schemas";
import { createEnrollmentController } from "./enrollments.controller";
import {
  endEnrollmentSchema,
  enrollInGroupSchema,
  enrollSchema,
  transferSchema,
} from "./enrollments.schemas";
import { createEnrollmentService } from "./enrollments.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createEnrollmentRouter({ db, authenticate }: Deps): Router {
  const controller = createEnrollmentController(createEnrollmentService(db));
  const idParam = validate(idParamSchema, "params");
  // Authentication is attached per route, because this router sits at the API root.
  const admin = [authenticate, authorize("ADMIN")];

  const router = Router();
  router.post("/enrollments", ...admin, validate(enrollSchema), controller.enroll);
  router.patch("/enrollments/:id/end", ...admin, idParam, validate(endEnrollmentSchema), controller.end);
  router.post("/groups/:id/enrollments", ...admin, idParam, validate(enrollInGroupSchema), controller.enrollInGroup);
  router.get("/groups/:id/students", authenticate, idParam, validate(listQuerySchema, "query"), controller.groupStudents);
  router.get("/students/:id/enrollments", authenticate, idParam, controller.studentHistory);
  router.post("/students/:id/transfer", ...admin, idParam, validate(transferSchema), controller.transfer);
  return router;
}