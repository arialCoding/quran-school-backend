import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "../db/schema";
import { env } from "./env";

export function createDatabase(dbPath: string) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const sqlite = new Database(dbPath);
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

export type AppDatabase = ReturnType<typeof createDatabase>["db"];

// Lazy singleton: nothing touches the disk until it is first requested.
let instance: ReturnType<typeof createDatabase> | undefined;
export function getDatabase() {
  instance ??= createDatabase(env.DATABASE_PATH);
  return instance;
}

export type DbExecutor = Pick<AppDatabase, "select" | "insert" | "update" | "delete">;