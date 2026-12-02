import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type {
  CreateSessionInput,
  GroupAttendanceStatsQuery,
  ListSessionsQuery,
  RecordAttendanceInput,
  StudentAttendanceQuery,
  UpdateAttendanceInput,
  AttendanceDayQuery,
  AttendanceStatsQuery,
} from "./attendance.schemas";
import type { AttendanceService } from "./attendance.service";

const idOf = (req: Request) => Number(req.params.id);

export function createAttendanceController(service: AttendanceService) {
  return {
    createSession: asyncHandler(async (req, res) => {
      const session = service.createSession(getAuth(req), req.body as CreateSessionInput);
      sendSuccess(res, session, {
        status: 201,
        message: "Session created successfully",
      });
    }),

    listGroupSessions: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.listGroupSessions(
          getAuth(req),
          idOf(req),
          req.query as unknown as ListSessionsQuery,
        ),
      );
    }),

    groupDay: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.groupDay(getAuth(req), idOf(req), req.query as unknown as AttendanceDayQuery),
      );
    }),

    attendanceStats: asyncHandler(async (req, res) => {
      sendSuccess(res, service.attendanceStats(getAuth(req), req.query as unknown as AttendanceStatsQuery));
    }),

    recordAttendance: asyncHandler(async (req, res) => {
      const result = service.recordAttendance(
        getAuth(req),
        idOf(req),
        req.body as RecordAttendanceInput,
      );
      sendSuccess(res, result, {
        status: 201,
        message: "Attendance recorded successfully",
      });
    }),

    getSessionAttendance: asyncHandler(async (req, res) => {
      sendSuccess(res, service.getSessionAttendance(getAuth(req), idOf(req)));
    }),

    updateAttendance: asyncHandler(async (req, res) => {
      const record = service.updateAttendance(
        getAuth(req),
        idOf(req),
        req.body as UpdateAttendanceInput,
      );
      sendSuccess(res, record, { message: "Attendance updated successfully" });
    }),

    studentHistory: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.listStudentAttendance(
          getAuth(req),
          idOf(req),
          req.query as unknown as StudentAttendanceQuery,
        ),
      );
    }),

    groupStats: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.groupStats(
          getAuth(req),
          idOf(req),
          req.query as unknown as GroupAttendanceStatsQuery,
        ),
      );
    }),
  };
}
