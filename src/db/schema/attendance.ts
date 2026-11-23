import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sessions } from "./sessions";
import { students } from "./students";

const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const attendanceRecords = sqliteTable(
  "attendance_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sessionId: integer("session_id")
      .notNull()
      .references(() => sessions.id),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    status: text("status", { enum: ["PRESENT", "ABSENT", "LATE", "EXCUSED"] }).notNull(),
    notes: text("notes"),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [
    check(
      "attendance_status_check",
      sql`${t.status} IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')`,
    ),
    uniqueIndex("uq_attendance_session_student").on(t.sessionId, t.studentId),
    index("idx_attendance_student").on(t.studentId),
  ],
);