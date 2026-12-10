import { existsSync } from "node:fs";
import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { type AppDatabase, getDatabase } from "../config/database";
import { env } from "../config/env";
import { logger } from "../config/logger";

/**
 * Resolves the migrations folder for every supported runtime:
 * - Packaged desktop app: MIGRATIONS_DIR (extraResources).
 * - Docker / `node dist/src/server.js`: cwd/src/db/migrations.
 * - Compiled output that copied migrations next to the JS file.
 */
export function resolveMigrationsFolder(): string {
  const candidates = [
    env.MIGRATIONS_DIR,
    path.resolve(__dirname, "migrations"),
    path.resolve(process.cwd(), "src/db/migrations"),
    path.resolve(process.cwd(), "dist/src/db/migrations"),
  ].filter((value): value is string => Boolean(value));

  const folder = candidates.find((candidate) => existsSync(candidate));
  if (!folder) {
    throw new Error(
      `Database migrations folder not found. Looked in:\n${candidates
        .map((candidate) => `  - ${candidate}`)
        .join("\n")}`,
    );
  }
  return folder;
}

export function runMigrations(db: AppDatabase): void {
  migrate(db, { migrationsFolder: resolveMigrationsFolder() });
}

if (require.main === module) {
  const { db, sqlite } = getDatabase();
  runMigrations(db);
  logger.info("Migrations applied");
  sqlite.close();
}
