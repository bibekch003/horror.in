import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import { providerCatalogue, activeProviders } from "@/lib/providers/catalogue";
import { Badge, Card, CardBody, CardHeader, Stat } from "@/components/ui/primitives";
import { AdminConsole } from "@/components/admin/admin-console";

export const metadata: Metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const current = await getSession();
  if (!current) return null;
  if (current.user.role !== "admin") redirect("/dashboard");

  const [counts, jobs, audit, flags, users] = await Promise.all([
    queryOne<Record<string, string>>(
      `SELECT
         (SELECT count(*)::text FROM users) AS users,
         (SELECT count(*)::text FROM users WHERE status = 'suspended') AS suspended,
         (SELECT count(*)::text FROM projects WHERE deleted_at IS NULL) AS projects,
         (SELECT count(*)::text FROM stories) AS stories,
         (SELECT count(*)::text FROM video_exports WHERE status = 'ready') AS exports,
         (SELECT count(*)::text FROM generation_jobs WHERE status IN ('pending','processing')) AS queue,
         (SELECT count(*)::text FROM generation_jobs WHERE status = 'failed') AS failed,
         (SELECT coalesce(sum(size_bytes),0)::text FROM audio_assets) AS audio_bytes,
         (SELECT coalesce(sum(size_bytes),0)::text FROM video_exports) AS video_bytes,
         (SELECT count(*)::text FROM music_assets WHERE verified = false) AS unverified,
         (SELECT count(*)::text FROM reference_sources WHERE status = 'pending_review') AS references_pending`,
    ),
    query(`SELECT id, kind, status, progress, error, created_at FROM generation_jobs ORDER BY created_at DESC LIMIT 15`),
    query(`SELECT action, actor_id, target_type, target_id, ip, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 20`),
    query(`SELECT key, enabled, description FROM feature_flags ORDER BY key`),
    query(`SELECT id, email, role, status, plan, credit_balance, created_at, last_login_at FROM users ORDER BY created_at DESC LIMIT 25`),
  ]);

  const bytes = Number(counts?.audio_bytes ?? 0) + Number(counts?.video_bytes ?? 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label">Administrator</p>
          <h1 className="mt-2 font-display text-2xl font-semibold">System console</h1>
          <p className="mt-1 text-[13px] text-content-muted">Aggregates only — story text is never exposed here.</p>
        </div>
        <div className="flex items-center gap-2">
          {(["llm", "tts", "image", "storage"] as const).map((k) => (
            <Badge key={k} tone="neutral">
              {k}: {activeProviders()[k]}
            </Badge>
          ))}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Users" value={Number(counts?.users ?? 0)} hint={`${Number(counts?.suspended ?? 0)} suspended`} />
        <Stat label="Projects" value={Number(counts?.projects ?? 0)} hint={`${Number(counts?.stories ?? 0)} stories`} />
        <Stat label="Queue" value={Number(counts?.queue ?? 0)} hint={`${Number(counts?.failed ?? 0)} failed`} />
        <Stat label="Media stored" value={`${(bytes / 1024 / 1024).toFixed(1)} MB`} hint={`${Number(counts?.exports ?? 0)} exports`} />
      </div>

      {(Number(counts?.unverified ?? 0) > 0 || Number(counts?.references_pending ?? 0) > 0) ? (
        <div className="rounded-lg border border-signal-warning/30 bg-signal-warning/5 px-4 py-3 text-[13px] text-[#E3CE7C]">
          Review needed: {Number(counts?.unverified ?? 0)} unverified music licences, {Number(counts?.references_pending ?? 0)} reference
          sources pending approval.
        </div>
      ) : null}

      <AdminConsole
        users={users as never}
        flags={flags as never}
        providers={providerCatalogue()}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-[14px] font-semibold">Recent jobs</h2>
          </CardHeader>
          <CardBody className="divide-y divide-line/70">
            {jobs.length === 0 ? (
              <p className="py-2 text-[13px] text-content-muted">No jobs recorded.</p>
            ) : (
              (jobs as { id: string; kind: string; status: string; progress: number; error: string | null; created_at: string }[]).map((j) => (
                <div key={j.id} className="flex items-center justify-between gap-2 py-2 text-[13px]">
                  <span className="capitalize text-content-muted">{j.kind.replace(/_/g, " ")}</span>
                  <Badge tone={j.status === "completed" ? "success" : j.status === "failed" ? "danger" : "neutral"}>{j.status}</Badge>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-[14px] font-semibold">Audit trail</h2>
          </CardHeader>
          <CardBody className="divide-y divide-line/70">
            {audit.length === 0 ? (
              <p className="py-2 text-[13px] text-content-muted">No audit entries.</p>
            ) : (
              (audit as { action: string; actor_id: string | null; target_type: string | null; created_at: string }[]).map((a, i) => (
                <div key={i} className="flex items-center justify-between gap-2 py-1.5 text-2xs">
                  <span className="text-content-muted">{a.action}</span>
                  <span className="text-content-faint">{new Date(a.created_at).toLocaleString()}</span>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
