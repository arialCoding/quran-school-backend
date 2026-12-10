import path from "node:path";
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
import type { PdfRenderer } from "./modules/reports/reports.pdf";
import { createReportsRouter } from "./modules/reports/reports.routes";
import { createSchoolRouter, createSetupRouter } from "./modules/setup/setup.routes";

export interface CreateAppOptions {
  /** Directory containing the built frontend (index.html + assets). */
  webDir?: string;
  /** PDF implementation. Defaults to the server-side Puppeteer renderer. */
  pdfRenderer?: PdfRenderer;
}

export function createApp(db: AppDatabase, options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          // The app is intentionally served over plain HTTP on a LAN. This
          // directive would rewrite asset URLs to https:// and break them.
          "upgrade-insecure-requests": null,
        },
      },
    }),
  );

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
  api.use(
    createReportsRouter({ db, authenticate, pdfRenderer: options.pdfRenderer }),
  );

  app.use("/api/v1", api);

  if (options.webDir) {
    const webDir = path.resolve(options.webDir);
    const indexFile = path.join(webDir, "index.html");

    // Hashed Vite assets are safe to cache forever.
    app.use(
      "/assets",
      express.static(path.join(webDir, "assets"), {
        immutable: true,
        maxAge: "1y",
      }),
    );
    app.use(express.static(webDir, { index: false, maxAge: "5m" }));

    // SPA fallback: client-side routes (e.g. /students/12) must return the app.
    app.get("*", (req, res, next) => {
      if (req.path === "/api" || req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(indexFile, (error) => {
        if (error) next(error);
      });
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}