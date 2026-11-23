import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { groups } from "./groups";
import { students } from "./students";
import { teachers } from "./teachers";

const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const memorizationRecords = sqliteTable(
  "memorization_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    studentId: integer("student_id")
      .notNull()
      .references(() => students.id),
    // Nullable: admin-created records are not necessarily attributed to a teacher.
    teacherId: integer("teacher_id").references(() => teachers.id),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id),
    recordType: text("record_type", { enum: ["NEW", "REVISION"] }).notNull(),
    startSurahNumber: integer("start_surah_number").notNull(),
    endSurahNumber: integer("end_surah_number").notNull(),
    startVerse: integer("start_verse").notNull(),
    endVerse: integer("end_verse").notNull(),
    evaluation: integer("evaluation"),
    notes: text("notes"),
    sessionDate: text("session_date").notNull(),
    createdAt: text("created_at").notNull().default(nowUtc),
  },
  (t) => [
    check("memorization_record_type_check", sql`${t.recordType} IN ('NEW', 'REVISION')`),
    check(
      "memorization_surah_range_check",
      sql`${t.startSurahNumber} BETWEEN 1 AND 114 AND ${t.endSurahNumber} BETWEEN 1 AND 114 AND ${t.startSurahNumber} <= ${t.endSurahNumber}`,
    ),
    check(
      "memorization_verse_range_check",
      sql`${t.startVerse} >= 1 AND ${t.endVerse} >= 1 AND (${t.startSurahNumber} <> ${t.endSurahNumber} OR ${t.startVerse} <= ${t.endVerse})`,
    ),
    check(
      "memorization_evaluation_check",
      sql`${t.evaluation} IS NULL OR (${t.evaluation} BETWEEN 1 AND 5)`,
    ),
    index("idx_memorization_student_date").on(t.studentId, t.sessionDate),
    index("idx_memorization_group_date").on(t.groupId, t.sessionDate),
    index("idx_memorization_teacher").on(t.teacherId),
  ],
);