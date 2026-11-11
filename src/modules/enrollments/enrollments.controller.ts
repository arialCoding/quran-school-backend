import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type { ListQuery } from "../../shared/utils/schemas";
import type {
  EndEnrollmentInput,
  EnrollInGroupInput,
  EnrollInput,
  TransferInput,
} from "./enrollments.schemas";
import type { EnrollmentService } from "./enrollments.service";

const idOf = (req: Request) => Number(req.params.id);

export function createEnrollmentController(service: EnrollmentService) {
  return {
    enroll: asyncHandler(async (req, res) => {
      const enrollment = service.enroll(getAuth(req).userId, req.body as EnrollInput);
      sendSuccess(res, enrollment, { status: 201, message: "Student enrolled successfully" });
    }),

    enrollInGroup: asyncHandler(async (req, res) => {
      const { studentId, startDate } = req.body as EnrollInGroupInput;
      const enrollment = service.enroll(getAuth(req).userId, {
        studentId,
        startDate,
        groupId: idOf(req),
      });
      sendSuccess(res, enrollment, { status: 201, message: "Student enrolled successfully" });
    }),

    end: asyncHandler(async (req, res) => {
      const enrollment = service.end(getAuth(req).userId, idOf(req), req.body as EndEnrollmentInput);
      sendSuccess(res, enrollment, { message: "Enrollment ended successfully" });
    }),

    transfer: asyncHandler(async (req, res) => {
      const enrollment = service.transfer(getAuth(req).userId, idOf(req), req.body as TransferInput);
      sendSuccess(res, enrollment, { status: 201, message: "Student transferred successfully" });
    }),

    studentHistory: asyncHandler(async (req, res) => {
      sendSuccess(res, service.listForStudent(getAuth(req), idOf(req)));
    }),

    groupStudents: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.listGroupStudents(getAuth(req), idOf(req), req.query as unknown as ListQuery),
      );
    }),
  };
}