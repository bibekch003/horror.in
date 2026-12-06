import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { runDiagnostics } from "@/lib/diagnostics";

export const metadata: Metadata = { title: "Deployment check", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Public, read-only health page. It shows what is broken and how to fix it, so
 * a failed sign-in never has to be debugged blind. It exposes no secrets — only
 * booleans, driver names and error codes.
 */
export default async function SetupPage() {
  let diag;
  let crash: string | null = null;
  try {
    diag = await runDiagnostics();
  } catch (err) {
    crash = (err as Error).message;
  }

  return (
    <div className="mx-auto max-w-2xl px-5 py-12">
      <p className="label">HORRIFY AI</p>
      <h1 className="mt-2 font-display text-2xl font-semibold">Deployment check</h1>
      <p className="mt-1 text-[13px] leading-6 text-content-muted">
        This page reports what the app can actually reach. No secret values are shown.
      </p>

      {crash ? (
        <div className="mt-6 rounded-xl border border-signal-danger/40 bg-signal-danger/10 p-4 text-[13px] text-[#F0A9A3]">
          The app could not read its own configuration: {crash}
          <br />
          Set <code>DATABASE_URL</code> and redeploy.
        </div>
      ) : null}

      {diag ? (
        <>
          <div
            className={`mt-6 rounded-xl border p-4 ${
              diag.ready ? "border-signal-success/40 bg-signal-success/10" : "border-signal-warning/40 bg-signal-warning/5"
            }`}
          >
            <p className="text-[14px] font-medium">
              {diag.ready ? "Ready — sign-in and sign-up should work." : "Not ready — this is why sign-in fails."}
            </p>
          </div>

          <ul className="mt-4 space-y-2">
            {diag.checks.map((c) => (
              <li key={c.key} className="surface p-3.5">
                <div className="flex items-start gap-2.5">
                  {c.ok ? (
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-signal-success" aria-hidden />
                  ) : (
                    <XCircle size={16} className="mt-0.5 shrink-0 text-signal-danger" aria-hidden />
                  )}
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-content">{c.label}</p>
                    <p className="mt-0.5 break-words text-xs leading-5 text-content-muted">{c.detail}</p>
                    {c.fix ? (
                      <p className="mt-1 text-xs leading-5 text-[#E3CE7C]">
                        <span className="text-content">Fix:</span> {c.fix}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <dl className="mt-6 grid grid-cols-2 gap-2 text-2xs">
            {Object.entries(diag.config).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-line px-3 py-2">
                <dt className="text-content-faint">{k}</dt>
                <dd className="mt-0.5 break-words text-content-muted">{String(v)}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-6 text-xs leading-5 text-content-faint">
            Machine-readable version: <code>/api/health</code>. Command-line version: <code>npm run doctor</code>.
          </p>
        </>
      ) : null}

      <Link href="/login" className="mt-8 inline-block text-[13px] text-ember-bright hover:underline">
        Back to sign in
      </Link>
    </div>
  );
}
