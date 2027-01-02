import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const optionalBooleanFromEnv = z
  .union([z.boolean(), z.enum(["true", "false", ""])])
  .optional()
  .transform((val) => {
    if (val === undefined || val === "") return undefined;
    if (typeof val === "boolean") return val;
    return val === "true";
  });

const PLACEHOLDER_SECRET_MARKERS = [
  "your_secret_key",
  "your_refresh_secret",
  "change_this",
  "changeme",
];

function isValidHttpOrigin(value: string): boolean {
  if (value === "*") return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin === value.replace(/\/+$/, "")
    );
  } catch {
    return false;
  }
}

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().default(5000),
    FRONTEND_URL: z.string().url().default("http://localhost:5173"),
    CORS_ORIGINS: z.string().optional().default(""),
    DATABASE_URL: z.string().url().optional(),
    JWT_SECRET: z
      .string()
      .min(32, "JWT_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
    COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).optional(),
    COOKIE_SECURE: optionalBooleanFromEnv,
    STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().default("auto"),
    S3_ENDPOINT: z.string().url().optional().or(z.literal("")),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: z.coerce.boolean().default(false),
    AI_PROVIDER: z.enum(["none", "openai", "gemini"]).default("none"),
    AI_API_KEY: z.string().optional(),
    AI_MODEL: z.string().optional(),
    AI_BASE_URL: z.string().url().optional().or(z.literal("")),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(20000),
    AI_EMBEDDING_PROVIDER: z.enum(["none", "openai", "gemini"]).optional(),
    AI_EMBEDDING_MODEL: z.string().optional(),
    AI_EMBEDDING_DIMENSIONS: z.coerce
      .number()
      .int()
      .default(768)
      .refine((v) => v === 768, {
        message:
          "AI_EMBEDDING_DIMENSIONS must be 768 to match PostgreSQL vector(768) columns and HNSW indexes.",
      }),
    ENABLE_PUBLIC_DEMO_ACCESS: optionalBooleanFromEnv.default(false),
    DEMO_DATA_NAMESPACE: z.string().regex(/^hirevora-public-demo-[a-z0-9-]{1,32}$/).optional(),
  })
  .superRefine((data, ctx) => {
    const effectiveSameSite = data.COOKIE_SAME_SITE ?? "strict";
    const effectiveSecure =
      data.COOKIE_SECURE ?? data.NODE_ENV === "production";

    if (effectiveSameSite === "none" && !effectiveSecure) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["COOKIE_SECURE"],
        message: "COOKIE_SECURE must be true when COOKIE_SAME_SITE=none",
      });
    }

    if (data.CORS_ORIGINS) {
      const origins = data.CORS_ORIGINS.split(",")
        .map((o) => o.trim())
        .filter(Boolean);
      for (const origin of origins) {
        if (!isValidHttpOrigin(origin)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["CORS_ORIGINS"],
            message: `Invalid CORS origin '${origin}'. Explicit http(s) origin required; wildcards are disallowed.`,
          });
        }
      }
    }

    if (data.STORAGE_PROVIDER === "s3") {
      if (!data.S3_BUCKET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["S3_BUCKET"],
          message: "S3_BUCKET is required when STORAGE_PROVIDER=s3",
        });
      }
      if (!data.S3_ACCESS_KEY_ID) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["S3_ACCESS_KEY_ID"],
          message: "S3_ACCESS_KEY_ID is required when STORAGE_PROVIDER=s3",
        });
      }
      if (!data.S3_SECRET_ACCESS_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["S3_SECRET_ACCESS_KEY"],
          message: "S3_SECRET_ACCESS_KEY is required when STORAGE_PROVIDER=s3",
        });
      }
    }

    if (data.NODE_ENV === "production") {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message: "DATABASE_URL is required in production",
        });
      }

      if (data.STORAGE_PROVIDER !== "s3") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["STORAGE_PROVIDER"],
          message:
            "STORAGE_PROVIDER must be 's3' in production (local disk storage is not allowed)",
        });
      }

      for (const [key, val] of [
        ["JWT_SECRET", data.JWT_SECRET],
        ["JWT_REFRESH_SECRET", data.JWT_REFRESH_SECRET],
      ] as const) {
        const lower = val.toLowerCase();
        if (PLACEHOLDER_SECRET_MARKERS.some((m) => lower.includes(m))) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} must not use a placeholder value in production`,
          });
        }
      }

      const aiEnabled =
        data.AI_PROVIDER !== "none" ||
        (data.AI_EMBEDDING_PROVIDER !== undefined &&
          data.AI_EMBEDDING_PROVIDER !== "none");
      if (aiEnabled && !data.AI_API_KEY?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["AI_API_KEY"],
          message:
            "AI_API_KEY is required in production when AI_PROVIDER or AI_EMBEDDING_PROVIDER is enabled",
        });
      }
    }

    if (data.ENABLE_PUBLIC_DEMO_ACCESS && !data.DEMO_DATA_NAMESPACE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DEMO_DATA_NAMESPACE"],
        message: "DEMO_DATA_NAMESPACE is required when public demo access is enabled",
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: NodeJS.ProcessEnv) {
  return envSchema.safeParse(rawEnv);
}

export function getAllowedCorsOrigins(config: Pick<EnvConfig, "FRONTEND_URL" | "CORS_ORIGINS">): string[] {
  const set = new Set<string>();
  set.add(new URL(config.FRONTEND_URL).origin);
  if (config.CORS_ORIGINS) {
    for (const part of config.CORS_ORIGINS.split(",")) {
      const trimmed = part.trim().replace(/\/+$/, "");
      if (trimmed) set.add(trimmed);
    }
  }
  return Array.from(set);
}

export function getRefreshCookieOptions(
  config: Pick<EnvConfig, "NODE_ENV" | "COOKIE_SAME_SITE" | "COOKIE_SECURE">
): {
  httpOnly: true;
  secure: boolean;
  sameSite: "strict" | "lax" | "none";
  path: string;
  maxAge: number;
} {
  const sameSite = config.COOKIE_SAME_SITE ?? "strict";
  const secure = config.COOKIE_SECURE ?? config.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

const parsedEnv = parseEnv(process.env);

if (!parsedEnv.success) {
  console.error("❌ Invalid environment variables:");
  console.error(parsedEnv.error.format());
  process.exit(1);
}

export const env = parsedEnv.data;

export const isDevelopment = env.NODE_ENV === "development";
export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
