import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db/pool";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

interface Check {
  ok: boolean;
  detail?: string;
  latencyMs?: number;
  fix?: string;
}

/**
 * Liveness + readiness in one place. This is what to open first when a
 * deployment misbehaves: it names the failing dependency and how to fix it
 * instead of leaving a generic 500 in the UI.
 */
export async function GET() {
  const started = Date.now();
  const checks: Record<string, Check> = {};

  try {
    const t0 = Date.now();
    await queryOne("SELECT 1 AS ok");
    checks.database = { ok: true, latencyMs: Date.now() - t0 };
  } catch (err) {
    const code = (err as { code?: string }).code;
    checks.database = {
      ok: false,
      detail: `${code ?? ""} ${(err as Error).message}`.trim().slice(0, 200),
      fix: "Check DATABASE_URL. Free tiers pause when idle — the first request after a pause is slow.",
    };
  }

  if (checks.database.ok) {
    try {
      const row = await queryOne<{ users: string | null; migrations: string | null }>(
        "SELECT to_regclass('public.users')::text AS users, to_regclass('public.schema_migrations')::text AS migrations",
      );
      const ready = Boolean(row?.users);
      checks.schema = {
        ok: ready,
        detail: ready ? "tables present" : "users table is missing",
        fix: ready ? undefined : "Run `npm run db:migrate`, or set MIGRATE_ON_BOOT=1 and restart.",
      };
    } catch (err) {
      checks.schema = { ok: false, detail: (err as Error).message.slice(0, 160) };
    }
  } else {
    checks.schema = { ok: false, detail: "skipped: database unreachable" };
  }

  if (checks.schema.ok) {
    try {
      const row = await queryOne<{ pending: string; processing: string; failed: string }>(
        `SELECT count(*) FILTER (WHERE status = 'pending')::text AS pending,
                count(*) FILTER (WHERE status = 'processing')::text AS processing,
                count(*) FILTER (WHERE status = 'failed')::text AS failed
           FROM generation_jobs`,
      );
      checks.queue = { ok: true, detail: `pending=${row?.pending ?? 0} processing=${row?.processing ?? 0} failed=${row?.failed ?? 0}` };
    } catch (err) {
      checks.queue = { ok: false, detail: (err as Error).message.slice(0, 160) };
    }
  }

  let storageDetail: string = "unknown";
  let storageOk = true;
  try {
    const { storage } = await import("@/lib/storage");
    storageDetail = storage().id;
  } catch (err) {
    storageOk = false;
    storageDetail = (err as Error).message;
  }
  checks.storage = { ok: storageOk, detail: storageDetail, fix: storageOk ? undefined : "Set the storage environment variables for the driver you chose." };

  // Never echoes secret values — only whether they are present.
  const e = env();
  const config = {
    databaseUrl: Boolean(e.DATABASE_URL),
    appUrl: e.APP_URL,
    storageDriver: e.STORAGE_DRIVER,
    llm: e.LLM_PROVIDER,
    tts: e.TTS_PROVIDER,
    image: e.IMAGE_PROVIDER,
    migrateOnBoot: e.MIGRATE_ON_BOOT !== "0",
    nodeEnv: e.NODE_ENV,
  };

  const ready = Boolean(checks.database?.ok && checks.schema?.ok);
  return NextResponse.json(
    {
      status: ready ? "ok" : "not_ready",
      ready,
      version: process.env.APP_VERSION ?? "0.8.1",
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - started,
      checks,
      config,
    },
    { status: ready ? 200 : 503 },
  );
}
