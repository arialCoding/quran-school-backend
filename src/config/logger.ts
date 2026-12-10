import fs from "node:fs";
import path from "node:path";
import pino from "pino";
import { env } from "./env";

const redact = {
  paths: [
    "req.headers.authorization",
    "req.headers.cookie",
    "*.password",
    "*.password_hash",
    "*.passwordHash",
    "*.token",
  ],
  censor: "[REDACTED]",
};

function createLogger(): pino.Logger {
  // Packaged desktop builds set DATA_DIR: keep a log file for support while
  // still mirroring to stdout.
  if (env.DATA_DIR) {
    const logDir = path.join(env.DATA_DIR, "logs");
    fs.mkdirSync(logDir, { recursive: true });

    return pino(
      { level: env.LOG_LEVEL, redact },
      pino.multistream([
        { level: env.LOG_LEVEL, stream: process.stdout },
        {
          level: env.LOG_LEVEL,
          stream: pino.destination({
            dest: path.join(logDir, "app.log"),
            sync: false,
          }),
        },
      ]),
    );
  }

  return pino({
    level: env.LOG_LEVEL,
    redact,
    ...(env.NODE_ENV === "development"
      ? {
          transport: {
            target: "pino-pretty",
            options: { colorize: true, translateTime: "SYS:HH:MM:ss" },
          },
        }
      : {}),
  });
}

export const logger = createLogger();
