import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/config/database";
import { runMigrations } from "../../src/db/migrate";
import { users } from "../../src/db/schema";

let dir: string;
let dbPath: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "quran-db-"));
  dbPath = path.join(dir, "test.db");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("database", () => {
  it("applies the required pragmas", () => {
    const { sqlite } = createDatabase(dbPath);
    expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(sqlite.pragma("busy_timeout", { simple: true })).toBe(5000);
    sqlite.close();
  });

  it("runs migrations and persists data across reopen", () => {
    const first = createDatabase(dbPath);
    runMigrations(first.db);
    first.db.insert(users).values({ username: "admin", passwordHash: "x", role: "ADMIN" }).run();
    first.sqlite.close();

    const second = createDatabase(dbPath);
    runMigrations(second.db); // idempotent
    const rows = second.db.select().from(users).where(eq(users.username, "admin")).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.isActive).toBe(true);
    second.sqlite.close();
  });

  it("rejects duplicate usernames and invalid roles", () => {
    const { db, sqlite } = createDatabase(dbPath);
    runMigrations(db);
    db.insert(users).values({ username: "a", passwordHash: "x", role: "ADMIN" }).run();
    expect(() =>
      db.insert(users).values({ username: "a", passwordHash: "x", role: "TEACHER" }).run(),
    ).toThrow();
    expect(() =>
      db.insert(users).values({ username: "b", passwordHash: "x", role: "HACKER" as never }).run(),
    ).toThrow();
    sqlite.close();
  });
});