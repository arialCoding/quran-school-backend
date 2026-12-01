import cors from "cors";
import express, { type Express, Router } from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import type { AppDatabase } from "./config/database";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { createAuthenticate } from "./middleware/authenticate";
import { errorHandler } from "./middleware/errorHandler";
import { notFound } from "./middleware/notFound";
import { createAuthRepository } from "./modules/auth/auth.repository";
import { createAuthRouter } from "./modules/auth/auth.routes";
import { sendSuccess } from "./shared/utils/response";
import { createTeacherRouter } from "./modules/teachers/teachers.routes";
import { createGroupRouter } from "./modules/groups/groups.routes";
import { createEnrollmentRouter } from "./modules/enrollments/enrollments.routes";
import { createStudentRouter } from "./modules/students/students.routes";
import { createMemorizationRouter } from "./modules/memorization/memorization.routes";
import { createAttendanceRouter } from "./modules/attendance/attendance.routes";
import { createPaymentRouter } from "./modules/payments/payments.routes";
import { createReportsRouter } from "./modules/reports/reports.routes";
import { createSchoolRouter, createSetupRouter } from "./modules/setup/setup.routes";

export function createApp(db: AppDatabase): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());

  if (env.CORS_ORIGINS.length > 0) {
    app.use(cors({ origin: env.CORS_ORIGINS }));
  }

  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === "/api/v1/health" },
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  const authRepository = createAuthRepository(db);
  const authenticate = createAuthenticate(authRepository);

  const api = Router();
  api.get("/health", (_req, res) => {
    sendSuccess(res, { status: "ok" });
  });
  api.use("/auth", createAuthRouter({ repo: authRepository, authenticate }));
  api.use("/setup", createSetupRouter({ db, authenticate }));
  api.use("/school", createSchoolRouter({ db, authenticate }));
  api.use("/teachers", createTeacherRouter({ db, authenticate }));
  api.use("/groups", createGroupRouter({ db, authenticate }));
  api.use("/students", createStudentRouter({ db, authenticate }));
  api.use(createEnrollmentRouter({ db, authenticate }));
  api.use(createMemorizationRouter({ db, authenticate }));
  api.use(createAttendanceRouter({ db, authenticate }));
  api.use(createPaymentRouter({ db, authenticate }));
  api.use(createReportsRouter({ db, authenticate }));

  app.use("/api/v1", api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}