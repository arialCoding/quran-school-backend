import type { Response } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import {
  buildAttendanceExport,
  buildIncomeExport,
  buildMemorizationExport,
  type ReportFile,
} from "./reports.export";
import { puppeteerPdfRenderer, type PdfRenderer } from "./reports.pdf";
import type {
  AttendanceExportQuery,
  AttendanceReportQuery,
  IncomeExportQuery,
  IncomeReportQuery,
  MemorizationExportQuery,
  MemorizationReportQuery,
} from "./reports.schemas";
import type { ReportsService } from "./reports.service";

function sendFile(res: Response, file: ReportFile): void {
  res.setHeader("Content-Type", file.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${file.fallbackFilename}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
  );
  res.send(file.body);
}

export function createReportsController(
  service: ReportsService,
  pdfRenderer: PdfRenderer = puppeteerPdfRenderer,
) {
  return {
    dashboard: asyncHandler(async (req, res) => {
      sendSuccess(res, service.dashboard(getAuth(req)));
    }),

    memorization: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.memorization(
          getAuth(req),
          req.query as unknown as MemorizationReportQuery,
        ),
      );
    }),

    attendance: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.attendance(
          getAuth(req),
          req.query as unknown as AttendanceReportQuery,
        ),
      );
    }),

    income: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.income(getAuth(req), req.query as unknown as IncomeReportQuery),
      );
    }),

    exportMemorization: asyncHandler(async (req, res) => {
      const { format, ...query } = req.query as unknown as MemorizationExportQuery;
      const data = service.memorizationExport(getAuth(req), query);
      sendFile(res, await buildMemorizationExport(data, format, pdfRenderer));
    }),

    exportAttendance: asyncHandler(async (req, res) => {
      const { format, ...query } = req.query as unknown as AttendanceExportQuery;
      const data = service.attendanceExport(getAuth(req), query);
      sendFile(res, await buildAttendanceExport(data, format, pdfRenderer));
    }),

    exportIncome: asyncHandler(async (req, res) => {
      const { format, ...query } = req.query as unknown as IncomeExportQuery;
      const data = service.incomeExport(getAuth(req), query);
      sendFile(res, await buildIncomeExport(data, format, pdfRenderer));
    }),
  };
}
