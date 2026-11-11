import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import { groups } from "./groups";
import { teachers } from "./teachers";

export const teacherGroups = sqliteTable(
  "teacher_groups",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    teacherId: integer("teacher_id")
      .notNull()
      .references(() => teachers.id),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id),
    assignedAt: text("assigned_at")
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (t) => [
    unique("uq_teacher_groups").on(t.teacherId, t.groupId),
    index("idx_teacher_groups_teacher").on(t.teacherId),
    index("idx_teacher_groups_group").on(t.groupId),
  ],
);