import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { students } from "./students";
import { users } from "./users";

const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const payments = sqliteTable(
  "payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    paymentDate: text("payment_date").notNull(),
    periodStart: text("period_start").notNull(),
    periodEnd: text("period_end").notNull(),
    notes: text("notes"),
    recordedBy: integer("recorded_by")
      .notNull()
      .references(() => users.id),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [
    check("payments_amount_positive_check", sql`${t.amountMinor} > 0`),
    check(
      "payments_currency_format_check",
      sql`length(${t.currency}) = 3 AND ${t.currency} GLOB '[A-Z][A-Z][A-Z]'`,
    ),
    check(
      "payments_period_range_check",
      sql`${t.periodStart} <= ${t.periodEnd}`,
    ),
    index("idx_payments_student_date").on(t.studentId, t.paymentDate),
    index("idx_payments_payment_date").on(t.paymentDate),
  ],
);