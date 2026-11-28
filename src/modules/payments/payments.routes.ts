import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { authorize } from "../../middleware/authorize";
import { validate } from "../../middleware/validate";
import { idParamSchema } from "../../shared/utils/schemas";
import { createPaymentController } from "./payments.controller";
import {
  createPaymentSchema,
  listPaymentsQuerySchema,
  studentPaymentsQuerySchema,
} from "./payments.schemas";
import { createPaymentService } from "./payments.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createPaymentRouter({ db, authenticate }: Deps): Router {
  const controller = createPaymentController(createPaymentService(db));
  const idParam = validate(idParamSchema, "params");
  const adminOnly = authorize("ADMIN");

  const router = Router();

  router.post(
    "/payments",
    authenticate,
    adminOnly,
    validate(createPaymentSchema),
    controller.create,
  );
  router.get(
    "/payments",
    authenticate,
    adminOnly,
    validate(listPaymentsQuerySchema, "query"),
    controller.list,
  );
  router.get("/payments/:id", authenticate, adminOnly, idParam, controller.get);
  router.get(
    "/students/:id/payments",
    authenticate,
    adminOnly,
    idParam,
    validate(studentPaymentsQuerySchema, "query"),
    controller.studentHistory,
  );

  return router;
}