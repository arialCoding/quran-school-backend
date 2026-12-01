import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

// Single-row table: the school this installation manages (id is always 1).
export const schoolSettings = sqliteTable(
  "school_settings",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    directorName: text("director_name"),
    phone: text("phone"),
    address: text("address"),
    createdAt: text("created_at").notNull().default(nowUtc),
    updatedAt: text("updated_at").notNull().default(nowUtc),
  },
  (t) => [check("school_settings_single_row", sql`${t.id} = 1`)],
);

export type SchoolSettings = typeof schoolSettings.$inferSelect;
export type NewSchoolSettings = typeof schoolSettings.$inferInsert;
