import { type RequestHandler, Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { AppDatabase } from "../../config/database";
import { env } from "../../config/env";
import { validate } from "../../middleware/validate";
import { authorize } from "../../middleware/authorize";
import { AppError } from "../../shared/errors/AppError";
import { createSetupController } from "./setup.controller";
import { initialSetupSchema, schoolUpdateSchema } from "./setup.schemas";
import { createSetupService } from "./setup.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

/** Public first-run endpoints: `GET /setup/status`, `POST /setup`. */
export function createSetupRouter({ db }: Deps): Router {
  const controller = createSetupController(createSetupService(db));

  const setupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === "test",
    handler: (_req, _res, next) =>
      next(new AppError(429, "TOO_MANY_REQUESTS", "Too many setup attempts, try again later")),
  });

  const router = Router();
  router.get("/status", controller.status);
  router.post("/", setupLimiter, validate(initialSetupSchema), controller.initialize);
  return router;
}

/** School profile created during setup: `GET /school` (any authenticated user). */
export function createSchoolRouter({ db, authenticate }: Deps): Router {
  const controller = createSetupController(createSetupService(db));

  const router = Router();
  router.get("/", authenticate, controller.getSchool);
  router.patch("/", authenticate, authorize("ADMIN"), validate(schoolUpdateSchema), controller.updateSchool);
  return router;
}
