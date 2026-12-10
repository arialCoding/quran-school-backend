import fs from "node:fs";
import type { Server } from "node:http";
import path from "node:path";
import { createApp } from "./app";
import { env } from "./config/env";
import { getDatabase } from "./config/database";
import { logger } from "./config/logger";
import { runMigrations } from "./db/migrate";
import { closePdfBrowser } from "./modules/reports/reports.pdf";
import type { PdfRenderer } from "./modules/reports/reports.pdf";

export interface StartServerOptions {
  /** Overrides env.PORT. */
  port?: number;
  /** Overrides env.HOST. */
  host?: string;
  /** Directory with the built frontend. Falls back to env.WEB_DIR. */
  webDir?: string;
  /** PDF implementation. Defaults to Puppeteer + system Chromium. */
  pdfRenderer?: PdfRenderer;
  /** Number of consecutive ports to try when the requested one is busy. */
  portFallback?: number;
}

export interface RunningServer {
  port: number;
  url: string;
  close(): Promise<void>;
  /** Creates a consistent SQLite snapshot in the backups folder. */
  backup(): Promise<string>;
}

function listen(app: ReturnType<typeof createApp>, port: number, host: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host);
    const onError = (error: NodeJS.ErrnoException) => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolve(server);
    };
    server.once("error", onError);
    server.once("listening", onListening);
  });
}

async function listenWithFallback(
  app: ReturnType<typeof createApp>,
  startPort: number,
  host: string,
  fallback: number,
): Promise<{ server: Server; port: number }> {
  const attempts = Math.max(1, fallback + 1);
  let lastError: unknown;

  for (let offset = 0; offset < attempts; offset += 1) {
    const port = startPort + offset;
    try {
      const server = await listen(app, port, host);
      return { server, port };
    } catch (error) {
      lastError = error;
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
      logger.warn({ port }, "Port is already in use, trying the next one");
    }
  }

  throw lastError;
}

function backupsFolder(): string {
  return env.DATA_DIR
    ? path.join(env.DATA_DIR, "backups")
    : path.resolve(process.cwd(), "backups");
}

/**
 * Starts the HTTP server. Kept reusable so desktop shells (Electron) can run
 * the exact same backend in-process, while `npm start`/Docker still call it
 * directly.
 */
export async function startServer(
  options: StartServerOptions = {},
): Promise<RunningServer> {
  const { db, sqlite } = getDatabase();
  runMigrations(db);

  const webDir = options.webDir ?? env.WEB_DIR;
  const app = createApp(db, {
    webDir,
    pdfRenderer: options.pdfRenderer,
  });

  const host = options.host ?? env.HOST;
  const startPort = options.port ?? env.PORT;
  const { server, port } = await listenWithFallback(
    app,
    startPort,
    host,
    options.portFallback ?? 0,
  );
  const url = `http://${host}:${port}`;

  logger.info(
    `Server listening on ${url}/api/v1 (${env.NODE_ENV})` +
      (webDir ? `, serving web UI from ${path.resolve(webDir)}` : ""),
  );

  let closed = false;

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      // Do not wait forever for keep-alive connections.
      setTimeout(resolve, 5_000).unref();
    });

    try {
      sqlite.close();
    } catch (error) {
      logger.error({ err: error }, "Error closing the database");
    }

    if (options.pdfRenderer?.close) {
      await options.pdfRenderer.close().catch((error: unknown) => {
        logger.error({ err: error }, "Error closing the PDF renderer");
      });
    } else if (!options.pdfRenderer) {
      await closePdfBrowser();
    }
  };

  const backup = async (): Promise<string> => {
    const folder = backupsFolder();
    fs.mkdirSync(folder, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const destination = path.join(folder, `quran-school-${stamp}.db`);
    await sqlite.backup(destination);
    logger.info({ destination }, "Database backup created");
    return destination;
  };

  return { port, url, close, backup };
}

if (require.main === module) {
  startServer()
    .then((running) => {
      const shutdown = (signal: string): void => {
        logger.info(`${signal} received, shutting down`);
        void running.close().finally(() => process.exit(0));
        setTimeout(() => process.exit(1), 10_000).unref();
      };

      process.on("SIGINT", () => shutdown("SIGINT"));
      process.on("SIGTERM", () => shutdown("SIGTERM"));
    })
    .catch((error: unknown) => {
      logger.error({ err: error }, "Failed to start the server");
      process.exit(1);
    });

  process.on("unhandledRejection", (reason) => {
    logger.error({ reason }, "Unhandled promise rejection");
  });
}
