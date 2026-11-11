import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { type AppDatabase, getDatabase } from "../config/database";
import { logger } from "../config/logger";

// Resolved from the project root so it works for both `tsx` and `dist/`.
const migrationsFolder = path.resolve(process.cwd(), "src/db/migrations");

export function runMigrations(db: AppDatabase): void {
  migrate(db, { migrationsFolder });
}

if (require.main === module) {
  const { db, sqlite } = getDatabase();
  runMigrations(db);
  logger.info("Migrations applied");
  sqlite.close();
}