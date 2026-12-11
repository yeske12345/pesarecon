import { isIP } from "node:net";
import { z } from "zod";

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return value;

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return value;
}, z.boolean());

const trustedProxyList = z.string().trim().min(1).refine((value) => value.split(",").every((entry) => {
  const [address, prefix, ...extra] = entry.trim().split("/");
  if (extra.length > 0 || !address) return false;
  const family = isIP(address);
  if (family === 0) return false;
  if (prefix === undefined) return true;
  return /^\d+$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128);
}), "TRUST_PROXY must be a comma-separated list of IP addresses or CIDR ranges.");

const databaseUrlSchema = z
  .string()
  .min(1, "DATABASE_URL must not be empty.")
  .refine(
    (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
    "DATABASE_URL must be a PostgreSQL connection string."
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_NAME: z.string().trim().min(1).default("Ujumu"),
    APP_VERSION: z.string().trim().min(1).default("0.1.0"),
    HOST: z.string().trim().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    TRUST_PROXY: z.union([booleanFromEnv, trustedProxyList]).default(false),
    REQUEST_BODY_LIMIT_BYTES: z.coerce
      .number()
      .int()
      .min(1_024)
      .max(50 * 1_024 * 1_024)
      .default(12_582_912),
    IMPORT_UPLOAD_DIRECTORY: z.string().trim().min(1).default("var/uploads"),
    IMPORT_MAX_FILE_SIZE_BYTES: z.coerce.number().int().min(1_024).max(50 * 1_024 * 1_024).default(10 * 1_024 * 1_024),
    IMPORT_MAX_ROWS: z.coerce.number().int().min(1).max(100_000).default(50_000),
    IMPORT_MAX_COLUMNS: z.coerce.number().int().min(1).max(500).default(100),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(10_000),
    DATABASE_URL: databaseUrlSchema.optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_CONNECT_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(5_000),
    DATABASE_IDLE_TIMEOUT_SECONDS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3_600)
      .default(30),
    APP_PUBLIC_URL: z.string().trim().url().default("http://localhost:5173"),
    DEV_AUTH_BYPASS: booleanFromEnv.default(false),
    DEV_AUTH_USER_EMAIL: z.string().trim().email().optional(),
    API_PUBLIC_URL: z.string().trim().url().default("http://localhost:4000"),
    RESEND_API_KEY: z.string().trim().min(1).optional(),
    PASSWORD_RESET_FROM_EMAIL: z.string().trim().min(3).max(255).optional(),
    /** 32-byte hex key for AES-256-GCM webhook secrets and OAuth tokens. */
    DATA_ENCRYPTION_KEY: z
      .string()
      .trim()
      .regex(/^[0-9a-fA-F]{64}$/, "DATA_ENCRYPTION_KEY must be 64 hex characters (32 bytes).")
      .optional(),
    WHATSAPP_CLOUD_ENABLED: booleanFromEnv.default(false),
    WHATSAPP_ACCESS_TOKEN: z.string().trim().optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().trim().optional(),
    WHATSAPP_APP_SECRET: z.string().trim().optional(),
    WHATSAPP_VERIFY_TOKEN: z.string().trim().min(1).optional(),
    WHATSAPP_GRAPH_API_VERSION: z.string().trim().min(1).default("v27.0"),
    WHATSAPP_DRY_RUN: booleanFromEnv.default(true),
    EMAIL_NOTIFICATIONS_ENABLED: booleanFromEnv.default(false),
    WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(8),
    WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(10_000),
    WEBHOOK_ALLOW_LOCALHOST: booleanFromEnv.default(false),
    PUBLIC_API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(10_000).default(120),
    INTEGRATION_REDIRECT_URI: z.string().trim().url().optional(),
    QUICKBOOKS_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
    QUICKBOOKS_CLIENT_ID: z.string().trim().optional(),
    QUICKBOOKS_CLIENT_SECRET: z.string().trim().optional(),
    XERO_CLIENT_ID: z.string().trim().optional(),
    XERO_CLIENT_SECRET: z.string().trim().optional(),
    SAGE_CLIENT_ID: z.string().trim().optional(),
    SAGE_CLIENT_SECRET: z.string().trim().optional(),
    ZOHO_CLIENT_ID: z.string().trim().optional(),
    ZOHO_CLIENT_SECRET: z.string().trim().optional(),
  })
  .superRefine((env, context) => {
    if (env.DEV_AUTH_BYPASS && env.NODE_ENV !== "development") {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["DEV_AUTH_BYPASS"], message: "DEV_AUTH_BYPASS is only allowed in development." });
    }
    if (env.DEV_AUTH_BYPASS && !env.DEV_AUTH_USER_EMAIL) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["DEV_AUTH_USER_EMAIL"], message: "DEV_AUTH_USER_EMAIL is required when DEV_AUTH_BYPASS is enabled." });
    }
    if (env.NODE_ENV === "production" && env.TRUST_PROXY === true) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TRUST_PROXY"],
        message: "Use an explicit trusted proxy IP/CIDR list in production; blanket proxy trust is unsafe.",
      });
    }
    if (env.NODE_ENV === "production" && env.INTEGRATION_REDIRECT_URI && !env.INTEGRATION_REDIRECT_URI.startsWith("https://")) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["INTEGRATION_REDIRECT_URI"], message: "INTEGRATION_REDIRECT_URI must use HTTPS in production." });
    }
    if (Boolean(env.RESEND_API_KEY) !== Boolean(env.PASSWORD_RESET_FROM_EMAIL)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["PASSWORD_RESET_FROM_EMAIL"],
        message: "RESEND_API_KEY and PASSWORD_RESET_FROM_EMAIL must be configured together.",
      });
    }
    if (env.NODE_ENV === "production" && env.RESEND_API_KEY && !env.APP_PUBLIC_URL.startsWith("https://")) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["APP_PUBLIC_URL"],
        message: "APP_PUBLIC_URL must use HTTPS when password reset email delivery is enabled in production.",
      });
    }
    if (env.NODE_ENV === "production" && !env.DATABASE_URL) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production.",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class EnvironmentValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid environment configuration:\n- ${issues.join("\n- ")}`);
    this.name = "EnvironmentValidationError";
    this.issues = issues;
  }
}

/**
 * Parses and validates environment configuration. Secrets are never included
 * in error messages; only variable names and validation messages are shown.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.join(".") || "environment";
      return `${path}: ${issue.message}`;
    });
    throw new EnvironmentValidationError(issues);
  }

  return result.data;
}
