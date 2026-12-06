import { NextResponse } from "next/server";
import { runDiagnostics } from "@/lib/diagnostics";

export const dynamic = "force-dynamic";

/** Machine-readable counterpart of /setup. Returns 503 until the app is usable. */
export async function GET() {
  try {
    const diag = await runDiagnostics();
    return NextResponse.json(
      {
        status: diag.ready ? "ok" : "not_ready",
        ready: diag.ready,
        version: process.env.APP_VERSION ?? "0.8.1",
        uptimeSeconds: Math.round(process.uptime()),
        checks: Object.fromEntries(
          diag.checks.map((c) => [c.key, { ok: c.ok, detail: c.detail, fix: c.fix }]),
        ),
        config: diag.config,
      },
      { status: diag.ready ? 200 : 503 },
    );
  } catch (err) {
    return NextResponse.json(
      { status: "error", ready: false, error: (err as Error).message },
      { status: 503 },
    );
  }
}
