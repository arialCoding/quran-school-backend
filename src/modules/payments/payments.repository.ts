import { and, count, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { payments } from "../../db/schema";

export type NewPayment = typeof payments.$inferInsert;

export interface PaymentView {
  id: number;
  studentId: number;
  amountMinor: number;
  currency: string;
  paymentDate: string;
  periodStart: string;
  periodEnd: string;
  notes: string | null;
  recordedBy: number;
  createdAt: string;
}

interface PaymentFilters {
  studentId?: number;
  from?: string;
  to?: string;
}

const columns = {
  id: payments.id,
  studentId: payments.studentId,
  amountMinor: payments.amountMinor,
  currency: payments.currency,
  paymentDate: payments.paymentDate,
  periodStart: payments.periodStart,
  periodEnd: payments.periodEnd,
  notes: payments.notes,
  recordedBy: payments.recordedBy,
  createdAt: payments.createdAt,
};

export function createPaymentRepository(db: DbExecutor) {
  const whereFor = (filters: PaymentFilters) =>
    and(
      filters.studentId !== undefined
        ? eq(payments.studentId, filters.studentId)
        : undefined,
      filters.from !== undefined
        ? gte(payments.paymentDate, filters.from)
        : undefined,
      filters.to !== undefined ? lte(payments.paymentDate, filters.to) : undefined,
    );

  return {
    create(values: NewPayment): PaymentView {
      return db.insert(payments).values(values).returning(columns).get()!;
    },

    findById(id: number): PaymentView | undefined {
      return db.select(columns).from(payments).where(eq(payments.id, id)).get();
    },

    list(params: PaymentFilters & { limit: number; offset: number }) {
      const where = whereFor(params);

      const items = db
        .select(columns)
        .from(payments)
        .where(where)
        .orderBy(desc(payments.paymentDate), desc(payments.id))
        .limit(params.limit)
        .offset(params.offset)
        .all();

      const total =
        db.select({ total: count() }).from(payments).where(where).get()?.total ?? 0;

      return { items, total };
    },

    // Used by Phase 10 income reports; all money aggregation stays integer-only.
    sumMinor(filters: PaymentFilters): number {
      const row = db
        .select({
          total: sql<number>`coalesce(sum(${payments.amountMinor}), 0)`,
        })
        .from(payments)
        .where(whereFor(filters))
        .get();
      return Number(row?.total ?? 0);
    },
  };
}