import type { Server } from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { getDatabase } from "./config/database";
import { logger } from "./config/logger";
import { runMigrations } from "./db/migrate";
import { closePdfBrowser } from "./modules/reports/reports.pdf";

const { db, sqlite } = getDatabase();
runMigrations(db);

const app = createApp(db);

const server: Server = app.listen(env.PORT, env.HOST, () => {
  logger.info(`Server listening on http://${env.HOST}:${env.PORT}/api/v1 (${env.NODE_ENV})`);
});

function shutdown(signal: string): void {
  logger.info(`${signal} received, shutting down`);
  void closePdfBrowser()
    .catch((err: unknown) => logger.error({ err }, "Error closing PDF browser"))
    .finally(() => {
      server.close((err) => {
        sqlite.close();
        if (err) {
          logger.error({ err }, "Error during shutdown");
          process.exit(1);
        }
        process.exit(0);
      });
    });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "Unhandled promise rejection");
});