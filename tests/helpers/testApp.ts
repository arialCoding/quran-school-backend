import { createApp } from "../../src/app";
import { createDatabase } from "../../src/config/database";
import { runMigrations } from "../../src/db/migrate";

export function createTestApp() {
  const { db, sqlite } = createDatabase(":memory:");
  runMigrations(db);
  return { app: createApp(db), db, sqlite };
}