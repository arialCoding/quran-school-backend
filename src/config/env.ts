import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default("0.0.0.0"),
  DATABASE_PATH: z.string().min(1).default("./data/quran-school.db"),
  SESSION_DURATION_HOURS: z.coerce.number().positive().default(12),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  CORS_ORIGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    )
    .refine((origins) => !origins.includes("*"), {
      message: "Wildcard CORS origin is not allowed",
    }),
  PAYMENT_CURRENCY: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, "PAYMENT_CURRENCY must be a 3-letter ISO 4217 code")
    .default("DZD"),
  /** Optional explicit path to a Chromium/Chrome executable used for PDF exports. */
  CHROMIUM_PATH: z.string().trim().optional(),

  /**
   * Directory used for user data (database, backups, logs) when the app is
   * packaged. Desktop shells set this to the OS application-data folder.
   * When set and DATABASE_PATH is not supplied explicitly, the database is
   * stored at `${DATA_DIR}/quran-school.db`.
   */
  DATA_DIR: z.string().trim().optional(),
  /** Directory containing the compiled frontend (index.html + assets). */
  WEB_DIR: z.string().trim().optional(),
  /** Directory containing the Drizzle migration folders. */
  MIGRATIONS_DIR: z.string().trim().optional(),
  /** Directory containing the Arabic fonts used by PDF reports. */
  REPORT_FONTS_DIR: z.string().trim().optional(),
});

export type Env = z.infer<typeof envSchema>;

function withDerivedDefaults(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (!source.DATA_DIR || source.DATABASE_PATH) return source;

  return {
    ...source,
    DATABASE_PATH: path.join(source.DATA_DIR, "quran-school.db"),
  };
}

function loadEnv(): Env {
  const result = envSchema.safeParse(withDerivedDefaults(process.env));
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    // Logger is not available yet (it depends on env), so write directly.
    console.error(`Invalid environment configuration:\n${problems}`);
    process.exit(1);
  }
  return result.data;
}

export const env = loadEnv();
