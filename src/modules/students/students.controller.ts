import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type {
  CreateStudentInput,
  ListStudentsQuery,
  UpdateStudentInput,
  StudentOverviewQuery,
  StudentOptionsQuery,
} from "./students.schemas";
import type { StudentService } from "./students.service";

const idOf = (req: Request) => Number(req.params.id);

export function createStudentController(service: StudentService) {
  return {
    create: asyncHandler(async (req, res) => {
      const student = service.create(getAuth(req).userId, req.body as CreateStudentInput);
      sendSuccess(res, student, { status: 201, message: "Student created successfully" });
    }),

    list: asyncHandler(async (req, res) => {
      sendSuccess(res, service.list(getAuth(req), req.query as unknown as ListStudentsQuery));
    }),

    overview: asyncHandler(async (req, res) => {
      sendSuccess(res, service.overview(getAuth(req), req.query as unknown as StudentOverviewQuery));
    }),

    options: asyncHandler(async (req, res) => {
      sendSuccess(res, service.options(getAuth(req), req.query as unknown as StudentOptionsQuery));
    }),

    get: asyncHandler(async (req, res) => {
      sendSuccess(res, service.get(getAuth(req), idOf(req)));
    }),

    update: asyncHandler(async (req, res) => {
      const student = service.update(getAuth(req), idOf(req), req.body as UpdateStudentInput);
      sendSuccess(res, student, { message: "Student updated successfully" });
    }),

    archive: asyncHandler(async (req, res) => {
      const student = service.archive(getAuth(req).userId, idOf(req));
      sendSuccess(res, student, { message: "Student archived successfully" });
    }),
  };
}
