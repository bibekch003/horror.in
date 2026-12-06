import { AlertTriangle } from "lucide-react";
import { queryOne } from "@/lib/db/pool";

/**
 * Shown on the auth screens when the deployment is not ready. It runs one
 * cheap probe and, if the database or schema is missing, says exactly what to
 * run — instead of letting the user hit a generic 500 on submit.
 */
export async function SetupBanner() {
  let problem: { title: string; detail: string; fix: string } | null = null;

  try {
    await queryOne("SELECT 1 AS ok");
    const row = await queryOne<{ users: string | null }>("SELECT to_regclass('public.users')::text AS users");
    if (!row?.users) {
      problem = {
        title: "Database schema is missing",
        detail: "The database is reachable but has no tables yet, so sign-up and sign-in cannot work.",
        fix: "Run `npm run db:migrate` once, or set MIGRATE_ON_BOOT=1 and restart the app.",
      };
    }
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    problem = {
      title: "Database is not reachable",
      detail: `${code} ${(err as Error).message}`.trim().slice(0, 180),
      fix: "Check DATABASE_URL. Free database tiers pause when idle — wake it, or use an always-on plan.",
    };
  }

  if (!problem) return null;

  return (
    <div className="mb-6 rounded-xl border border-signal-warning/40 bg-signal-warning/5 p-4">
      <div className="flex gap-2.5">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-signal-warning" aria-hidden />
        <div className="space-y-1">
          <p className="text-[13px] font-medium text-[#E3CE7C]">{problem.title}</p>
          <p className="text-xs leading-5 text-content-muted">{problem.detail}</p>
          <p className="text-xs leading-5 text-content-muted">
            <span className="text-content">Fix:</span> {problem.fix}
          </p>
          <p className="text-2xs text-content-faint">Diagnostics: open <code>/api/health</code> or run <code>npm run doctor</code>.</p>
        </div>
      </div>
    </div>
  );
}
