import "dotenv/config";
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
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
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
