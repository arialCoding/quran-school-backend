import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { groups } from "./groups";
import { teachers } from "./teachers";

const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const sessions = sqliteTable(
  "sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id),
    // Nullable: admin-created sessions are not necessarily attributed to a teacher.
    teacherId: integer("teacher_id").references(() => teachers.id),
    sessionDate: text("session_date").notNull(),
    startTime: text("start_time"),
    endTime: text("end_time"),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [
    check(
      "sessions_time_format_check",
      sql`(${t.startTime} IS NULL OR ${t.startTime} GLOB '[01][0-9]:[0-5][0-9]' OR ${t.startTime} GLOB '2[0-3]:[0-5][0-9]') AND (${t.endTime} IS NULL OR ${t.endTime} GLOB '[01][0-9]:[0-5][0-9]' OR ${t.endTime} GLOB '2[0-3]:[0-5][0-9]')`,
    ),
    check(
      "sessions_time_range_check",
      sql`(${t.startTime} IS NULL AND ${t.endTime} IS NULL) OR (${t.startTime} IS NOT NULL AND ${t.endTime} IS NOT NULL AND ${t.startTime} < ${t.endTime})`,
    ),
    index("idx_sessions_group_date").on(t.groupId, t.sessionDate),
    index("idx_sessions_teacher").on(t.teacherId),
  ],
);