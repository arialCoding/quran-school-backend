import { type RequestHandler, Router } from "express";
import type { AppDatabase } from "../../config/database";
import { validate } from "../../middleware/validate";
import { idParamSchema } from "../../shared/utils/schemas";
import { createAttendanceController } from "./attendance.controller";
import {
  createSessionSchema,
  groupAttendanceStatsQuerySchema,
  listSessionsQuerySchema,
  recordAttendanceSchema,
  studentAttendanceQuerySchema,
  updateAttendanceSchema,
  attendanceDayQuerySchema,
  attendanceStatsQuerySchema,
} from "./attendance.schemas";
import { createAttendanceService } from "./attendance.service";

interface Deps {
  db: AppDatabase;
  authenticate: RequestHandler;
}

export function createAttendanceRouter({ db, authenticate }: Deps): Router {
  const controller = createAttendanceController(createAttendanceService(db));
  const idParam = validate(idParamSchema, "params");

  const router = Router();

  router.get(
    "/attendance/stats",
    authenticate,
    validate(attendanceStatsQuerySchema, "query"),
    controller.attendanceStats,
  );
  router.get(
    "/groups/:id/attendance/day",
    authenticate,
    idParam,
    validate(attendanceDayQuerySchema, "query"),
    controller.groupDay,
  );

  // Sessions
  router.post(
    "/sessions",
    authenticate,
    validate(createSessionSchema),
    controller.createSession,
  );
  router.get(
    "/groups/:id/sessions",
    authenticate,
    idParam,
    validate(listSessionsQuerySchema, "query"),
    controller.listGroupSessions,
  );

  // Attendance
  router.post(
    "/sessions/:id/attendance",
    authenticate,
    idParam,
    validate(recordAttendanceSchema),
    controller.recordAttendance,
  );
  router.get(
    "/sessions/:id/attendance",
    authenticate,
    idParam,
    controller.getSessionAttendance,
  );
  router.patch(
    "/attendance/:id",
    authenticate,
    idParam,
    validate(updateAttendanceSchema),
    controller.updateAttendance,
  );

  // History and statistics
  router.get(
    "/students/:id/attendance",
    authenticate,
    idParam,
    validate(studentAttendanceQuerySchema, "query"),
    controller.studentHistory,
  );
  router.get(
    "/groups/:id/attendance/stats",
    authenticate,
    idParam,
    validate(groupAttendanceStatsQuerySchema, "query"),
    controller.groupStats,
  );

  return router;
}
