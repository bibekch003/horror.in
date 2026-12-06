import { queryOne } from "@/lib/db/pool";
import { env } from "@/lib/env";

export interface DiagCheck {
  key: string;
  label: string;
  ok: boolean;
  detail: string;
  fix?: string;
}

export interface Diagnostics {
  ready: boolean;
  checks: DiagCheck[];
  config: Record<string, string | boolean>;
}

/**
 * The single source of truth for "is this deployment healthy".
 * Used by /api/health (machine) and /setup (human). Never returns secret values.
 */
export async function runDiagnostics(): Promise<Diagnostics> {
  const checks: DiagCheck[] = [];
  const e = env();

  checks.push({
    key: "config",
    label: "Environment",
    ok: Boolean(e.DATABASE_URL),
    detail: e.DATABASE_URL ? "DATABASE_URL is set" : "DATABASE_URL is missing",
    fix: e.DATABASE_URL ? undefined : "Set DATABASE_URL to a postgres:// connection string, then redeploy.",
  });

  let dbOk = false;
  try {
    const t0 = Date.now();
    await queryOne("SELECT 1 AS ok");
    dbOk = true;
    checks.push({ key: "database", label: "Database connection", ok: true, detail: `reachable (${Date.now() - t0} ms)` });
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    checks.push({
      key: "database",
      label: "Database connection",
      ok: false,
      detail: `${code} ${(err as Error).message}`.trim().slice(0, 220),
      fix:
        code === "ENOTFOUND" || code === "ETIMEDOUT" || code === "ECONNREFUSED"
          ? "Host unreachable. Supabase direct connections are IPv6-only — use the pooler host (…pooler.supabase.com) on IPv4-only hosts like Vercel. Free tiers also pause when idle."
          : code === "28P01" || code === "28000"
            ? "Wrong username or password in DATABASE_URL."
            : "Check DATABASE_URL, and that the database is running and reachable from this host.",
    });
  }

  if (dbOk) {
    try {
      const row = await queryOne<{ users: string | null }>("SELECT to_regclass('public.users')::text AS users");
      const hasSchema = Boolean(row?.users);
      checks.push({
        key: "schema",
        label: "Database schema",
        ok: hasSchema,
        detail: hasSchema ? "tables present" : "the users table is missing — migrations have not run",
        fix: hasSchema ? undefined : "Redeploy v0.8.1 (migrates on boot), or run `npm run db:migrate` against this database.",
      });
      if (hasSchema) {
        const counts = await queryOne<{ users: string; migrations: string }>(
          "SELECT (SELECT count(*)::text FROM users) AS users, (SELECT count(*)::text FROM schema_migrations) AS migrations",
        );
        checks.push({
          key: "data",
          label: "Accounts",
          ok: true,
          detail: `${counts?.users ?? 0} user(s), ${counts?.migrations ?? 0} migration(s) applied`,
        });
      }
    } catch (err) {
      checks.push({ key: "schema", label: "Database schema", ok: false, detail: (err as Error).message.slice(0, 200) });
    }
  }

  try {
    const { storage } = await import("@/lib/storage");
    const driver = storage().id;
    const ephemeral = driver === "local" && Boolean(process.env.VERCEL);
    checks.push({
      key: "storage",
      label: "Asset storage",
      ok: !ephemeral,
      detail: ephemeral ? "local filesystem on a serverless host (files disappear on redeploy)" : driver,
      fix: ephemeral ? "Set STORAGE_DRIVER=s3 (or supabase) with bucket credentials." : undefined,
    });
  } catch (err) {
    checks.push({ key: "storage", label: "Asset storage", ok: false, detail: (err as Error).message, fix: "Set the storage environment variables for the chosen driver." });
  }

  try {
    const row = await queryOne<{ pending: string; processing: string }>(
      `SELECT count(*) FILTER (WHERE status='pending')::text AS pending,
              count(*) FILTER (WHERE status='processing')::text AS processing
         FROM generation_jobs`,
    );
    const pending = Number(row?.pending ?? 0);
    const processing = Number(row?.processing ?? 0);
    checks.push({
      key: "worker",
      label: "Media worker",
      ok: pending === 0 || processing > 0,
      detail: pending === 0 ? "no queued jobs" : `${pending} queued, ${processing} processing`,
      fix: pending > 0 && processing === 0 ? "Start the media worker (`python3 worker/main.py` or the worker container)." : undefined,
    });
  } catch {
    /* schema missing — already reported above */
  }

  const blocking = checks.filter((c) => !c.ok && c.key !== "worker");
  return {
    ready: blocking.length === 0,
    checks,
    config: {
      appUrl: e.APP_URL,
      nodeEnv: e.NODE_ENV,
      storage: e.STORAGE_DRIVER,
      llm: e.LLM_PROVIDER,
      tts: e.TTS_PROVIDER,
      image: e.IMAGE_PROVIDER,
      migrateOnBoot: e.MIGRATE_ON_BOOT !== "0",
      platform: process.env.VERCEL ? "vercel" : process.env.RENDER ? "render" : "self-hosted",
    },
  };
}
