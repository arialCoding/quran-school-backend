import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { groups } from "./groups";
import { students } from "./students";

export const enrollments = sqliteTable(
  "enrollments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    status: text("status", { enum: ["ACTIVE", "COMPLETED"] })
      .notNull()
      .default("ACTIVE"),
  },
  (t) => [
    check("enrollments_status_check", sql`${t.status} IN ('ACTIVE', 'COMPLETED')`),
    check(
      "enrollments_dates_check",
      sql`(${t.status} = 'ACTIVE' AND ${t.endDate} IS NULL) OR (${t.status} = 'COMPLETED' AND ${t.endDate} IS NOT NULL AND ${t.endDate} >= ${t.startDate})`,
    ),
    // A student can have at most one ACTIVE enrollment.
    uniqueIndex("uq_enrollments_one_active")
      .on(t.studentId)
      .where(sql`status = 'ACTIVE'`),
    index("idx_enrollments_student").on(t.studentId),
    index("idx_enrollments_group").on(t.groupId),
  ],
);