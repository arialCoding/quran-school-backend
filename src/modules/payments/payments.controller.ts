import type { Request } from "express";
import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type {
  CreatePaymentInput,
  ListPaymentsQuery,
  StudentPaymentsQuery,
} from "./payments.schemas";
import type { PaymentService } from "./payments.service";

const idOf = (req: Request) => Number(req.params.id);

export function createPaymentController(service: PaymentService) {
  return {
    create: asyncHandler(async (req, res) => {
      const payment = service.create(getAuth(req), req.body as CreatePaymentInput);
      sendSuccess(res, payment, {
        status: 201,
        message: "Payment recorded successfully",
      });
    }),

    list: asyncHandler(async (req, res) => {
      sendSuccess(res, service.list(req.query as unknown as ListPaymentsQuery));
    }),

    get: asyncHandler(async (req, res) => {
      sendSuccess(res, service.get(idOf(req)));
    }),

    studentHistory: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.listForStudent(
          idOf(req),
          req.query as unknown as StudentPaymentsQuery,
        ),
      );
    }),
  };
}