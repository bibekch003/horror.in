import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db/pool";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Liveness + dependency probe used by CI, Docker healthchecks and uptime monitors. */
export async function GET() {
  const started = Date.now();
  const checks: Record<string, { ok: boolean; detail?: string; latencyMs?: number }> = {};

  try {
    const t0 = Date.now();
    await queryOne("SELECT 1 AS ok");
    checks.database = { ok: true, latencyMs: Date.now() - t0 };
  } catch (err) {
    checks.database = { ok: false, detail: (err as Error).message };
  }

  try {
    const row = await queryOne<{ pending: string; processing: string; failed: string }>(
      `SELECT
         count(*) FILTER (WHERE status = 'pending')::text AS pending,
         count(*) FILTER (WHERE status = 'processing')::text AS processing,
         count(*) FILTER (WHERE status = 'failed')::text AS failed
       FROM generation_jobs`,
    );
    checks.queue = {
      ok: true,
      detail: `pending=${row?.pending ?? 0} processing=${row?.processing ?? 0} failed=${row?.failed ?? 0}`,
    };
  } catch (err) {
    checks.queue = { ok: false, detail: (err as Error).message };
  }

  let storageOk = true;
  let storageDetail: string = env().STORAGE_DRIVER;
  try {
    const { storage } = await import("@/lib/storage");
    storageDetail = storage().id;
  } catch (err) {
    storageOk = false;
    storageDetail = (err as Error).message;
  }
  checks.storage = { ok: storageOk, detail: storageDetail };

  const healthy = Object.values(checks).every((c) => c.ok);
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      version: process.env.APP_VERSION ?? "0.8.0",
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - started,
      checks,
    },
    { status: healthy ? 200 : 503 },
  );
}
