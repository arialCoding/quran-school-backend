import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type {
  CreateMemorizationInput,
  GroupMemorizationQuery,
  ListMemorizationQuery,
  ProgressQuery,
  StudentMemorizationQuery,
  UpdateMemorizationInput,
} from "./memorization.schemas";
import type { MemorizationService } from "./memorization.service";

const idOf = (req: Request) => Number(req.params.id);

export function createMemorizationController(service: MemorizationService) {
  return {
    create: asyncHandler(async (req, res) => {
      const record = service.create(getAuth(req), req.body as CreateMemorizationInput);
      sendSuccess(res, record, {
        status: 201,
        message: "Memorization record created successfully",
      });
    }),

    list: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.list(getAuth(req), req.query as unknown as ListMemorizationQuery),
      );
    }),

    get: asyncHandler(async (req, res) => {
      sendSuccess(res, service.get(getAuth(req), idOf(req)));
    }),

    update: asyncHandler(async (req, res) => {
      const record = service.update(
        getAuth(req),
        idOf(req),
        req.body as UpdateMemorizationInput,
      );
      sendSuccess(res, record, { message: "Memorization record updated successfully" });
    }),

    studentHistory: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.listForStudent(
          getAuth(req),
          idOf(req),
          req.query as unknown as StudentMemorizationQuery,
        ),
      );
    }),

    groupHistory: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.listForGroup(
          getAuth(req),
          idOf(req),
          req.query as unknown as GroupMemorizationQuery,
        ),
      );
    }),

    studentProgress: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.progressForStudent(
          getAuth(req),
          idOf(req),
          req.query as unknown as ProgressQuery,
        ),
      );
    }),

    groupProgress: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.progressForGroup(
          getAuth(req),
          idOf(req),
          req.query as unknown as ProgressQuery,
        ),
      );
    }),
  };
}