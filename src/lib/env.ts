import { z } from "zod";

/**
 * Environment is parsed once and validated. Nothing else in the app reads
 * process.env directly, so a missing variable fails loudly at the boundary
 * instead of producing a confusing runtime error deep inside a provider.
 */
const bool = (d: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined ? d : v === "1" || v.toLowerCase() === "true"));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required (postgres://user:pass@host:5432/db)"),
  APP_URL: z.string().default("http://localhost:3000"),
  /** Tri-state: unset means "secure in production, plain over http in dev". */
  SESSION_COOKIE_SECURE: z.enum(["1", "0", "true", "false"]).optional(),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 30).default(24 * 7),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(200).default(25),

  STORAGE_DRIVER: z.enum(["local", "s3", "supabase"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./var/storage"),
  STORAGE_PUBLIC_BASE: z.string().default("/api/assets"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_KEY: z.string().optional(),
  SUPABASE_BUCKET: z.string().optional(),

  LLM_PROVIDER: z.enum(["local", "openai-compatible", "gemini", "ollama"]).default("local"),
  LLM_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().optional(),
  LLM_MODEL: z.string().optional(),

  TTS_PROVIDER: z.enum(["local-preview", "openai-compatible", "kokoro", "piper", "elevenlabs"]).default("local-preview"),
  TTS_API_KEY: z.string().optional(),
  TTS_BASE_URL: z.string().optional(),
  TTS_MODEL: z.string().optional(),
  TTS_VOICE: z.string().optional(),

  IMAGE_PROVIDER: z.enum(["placeholder", "openai-compatible", "stability"]).default("placeholder"),
  IMAGE_API_KEY: z.string().optional(),
  IMAGE_BASE_URL: z.string().optional(),
  IMAGE_MODEL: z.string().optional(),

  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
  RATE_LIMIT_DISABLED: bool(false),
  /** Set to "0" to stop the server from applying migrations at boot. */
  MIGRATE_ON_BOOT: z.string().optional(),
  /** Set to "1" to require sign-in again (guest workspaces are disabled). */
  REQUIRE_AUTH: bool(false),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

const BUILD_PLACEHOLDER_DB = "postgresql://build:build@127.0.0.1:5432/build";

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // `next build` prerenders some routes, and runtime-only secrets such as
    // DATABASE_URL are absent there by design. Fall back to placeholders during
    // the build instead of failing it; the same values are rejected at runtime.
    if (isBuildPhase()) {
      cached = schema.parse({
        ...process.env,
        DATABASE_URL: process.env.DATABASE_URL ?? BUILD_PLACEHOLDER_DB,
      });
      return cached;
    }
    const detail = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration — ${detail}`);
  }
  cached = parsed.data;
  return cached;
}

/** True when running under `next build` (no DB connection is expected then). */
export function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Cookies are `Secure` in production by default. Setting
 * SESSION_COOKIE_SECURE=false is the only way to turn that off, which is needed
 * for plain-HTTP staging behind a private network — never for real traffic.
 */
export function secureCookies(): boolean {
  const explicit = env().SESSION_COOKIE_SECURE;
  if (explicit !== undefined) return explicit === "1" || explicit === "true";
  return isProduction();
}
