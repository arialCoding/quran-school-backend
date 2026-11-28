import type { AppDatabase, DbExecutor } from "../../config/database";
import { env } from "../../config/env";
import { AppError, NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { paginate } from "../../shared/utils/pagination";
import { createAuditRepository } from "../audit/audit.repository";
import { createStudentRepository } from "../students/students.repository";
import { createPaymentRepository } from "./payments.repository";
import type {
  CreatePaymentInput,
  ListPaymentsQuery,
  StudentPaymentsQuery,
} from "./payments.schemas";

export function createPaymentService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    payments: createPaymentRepository(tx),
    students: createStudentRepository(tx),
    audit: createAuditRepository(tx),
  });
  type Repos = ReturnType<typeof repos>;

  const mustPayment = (r: Repos, id: number) => {
    const payment = r.payments.findById(id);
    if (!payment) {
      throw new NotFoundError("Payment not found", "PAYMENT_NOT_FOUND");
    }
    return payment;
  };

  const resolveCurrency = (requested?: string): string => {
    const currency = requested ?? env.PAYMENT_CURRENCY;
    if (currency !== env.PAYMENT_CURRENCY) {
      throw new AppError(
        422,
        "CURRENCY_NOT_SUPPORTED",
        `Payments must use ${env.PAYMENT_CURRENCY}`,
        { currency: env.PAYMENT_CURRENCY },
      );
    }
    return currency;
  };

  return {
    create(auth: AuthContext, input: CreatePaymentInput) {
      return db.transaction(
        (tx) => {
          const r = repos(tx);

          if (!r.students.findById(input.studentId)) {
            throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
          }

          const payment = r.payments.create({
            studentId: input.studentId,
            amountMinor: input.amountMinor,
            currency: resolveCurrency(input.currency),
            paymentDate: input.paymentDate,
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            notes: input.notes ?? null,
            recordedBy: auth.userId,
          });

          r.audit.log({
            userId: auth.userId,
            action: "PAYMENT_CREATED",
            entityType: "payment",
            entityId: payment.id,
            details: {
              studentId: payment.studentId,
              amountMinor: payment.amountMinor,
              currency: payment.currency,
              paymentDate: payment.paymentDate,
              periodStart: payment.periodStart,
              periodEnd: payment.periodEnd,
            },
          });

          return payment;
        },
        { behavior: "immediate" },
      );
    },

    list(query: ListPaymentsQuery) {
      const r = repos(db);
      const { items, total } = r.payments.list({
        studentId: query.studentId,
        from: query.from,
        to: query.to,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });
      return paginate(items, total, query.page, query.limit);
    },

    get(id: number) {
      return mustPayment(repos(db), id);
    },

    listForStudent(studentId: number, query: StudentPaymentsQuery) {
      const r = repos(db);

      if (!r.students.findById(studentId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }

      const { items, total } = r.payments.list({
        studentId,
        from: query.from,
        to: query.to,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginate(items, total, query.page, query.limit);
    },

    // Prepared for Phase 10 reports; no HTTP endpoint is exposed yet.
    incomeTotal(query: { from?: string; to?: string }) {
      return repos(db).payments.sumMinor(query);
    },
  };
}

export type PaymentService = ReturnType<typeof createPaymentService>;