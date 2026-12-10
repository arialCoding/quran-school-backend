import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { authorize } from "../../middleware/authorize";
import { validate } from "../../middleware/validate";
import { createReportsController } from "./reports.controller";
import type { PdfRenderer } from "./reports.pdf";
import {
  attendanceExportQuerySchema,
  attendanceReportQuerySchema,
  incomeExportQuerySchema,
  incomeReportQuerySchema,
  memorizationExportQuerySchema,
  memorizationReportQuerySchema,
} from "./reports.schemas";
import { createReportsService } from "./reports.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
  pdfRenderer?: PdfRenderer;
}

export function createReportsRouter({ db, authenticate, pdfRenderer }: Deps): Router {
  const controller = createReportsController(createReportsService(db), pdfRenderer);
  const adminOnly = authorize("ADMIN");

  const router = Router();

  router.get("/reports/dashboard", authenticate, controller.dashboard);

  router.get(
    "/reports/memorization/export",
    authenticate,
    validate(memorizationExportQuerySchema, "query"),
    controller.exportMemorization,
  );
  router.get(
    "/reports/memorization",
    authenticate,
    validate(memorizationReportQuerySchema, "query"),
    controller.memorization,
  );

  router.get(
    "/reports/attendance/export",
    authenticate,
    validate(attendanceExportQuerySchema, "query"),
    controller.exportAttendance,
  );
  router.get(
    "/reports/attendance",
    authenticate,
    validate(attendanceReportQuerySchema, "query"),
    controller.attendance,
  );

  router.get(
    "/reports/income/export",
    authenticate,
    adminOnly,
    validate(incomeExportQuerySchema, "query"),
    controller.exportIncome,
  );
  router.get(
    "/reports/income",
    authenticate,
    adminOnly,
    validate(incomeReportQuerySchema, "query"),
    controller.income,
  );

  return router;
}
