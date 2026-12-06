import { ok, requireAdmin, route } from "@/lib/api";
import { query, queryOne } from "@/lib/db/pool";
import { providerCatalogue, activeProviders } from "@/lib/providers/catalogue";

/** Aggregates only — no story content or user text leaves the database. */
export const GET = route(async () => {
  await requireAdmin();

  const counts = await queryOne<Record<string, string>>(
    `SELECT
       (SELECT count(*)::text FROM users) AS users,
       (SELECT count(*)::text FROM users WHERE status = 'suspended') AS suspended_users,
       (SELECT count(*)::text FROM projects WHERE deleted_at IS NULL) AS projects,
       (SELECT count(*)::text FROM stories) AS stories,
       (SELECT count(*)::text FROM scenes) AS scenes,
       (SELECT count(*)::text FROM video_exports WHERE status = 'ready') AS exports_ready,
       (SELECT count(*)::text FROM generation_jobs WHERE status = 'pending') AS jobs_pending,
       (SELECT count(*)::text FROM generation_jobs WHERE status = 'processing') AS jobs_processing,
       (SELECT count(*)::text FROM generation_jobs WHERE status = 'failed') AS jobs_failed,
       (SELECT coalesce(sum(size_bytes),0)::text FROM audio_assets) AS audio_bytes,
       (SELECT count(*)::text FROM music_assets WHERE verified = false) AS unverified_licences,
       (SELECT count(*)::text FROM reference_sources WHERE status = 'pending_review') AS references_pending`,
  );

  const recentJobs = await query(
    `SELECT id, kind, status, progress, error, created_at, finished_at FROM generation_jobs
      ORDER BY created_at DESC LIMIT 15`,
  );
  const recentAudit = await query(
    `SELECT action, actor_id, target_type, target_id, created_at, ip FROM audit_logs ORDER BY created_at DESC LIMIT 25`,
  );
  const flags = await query(`SELECT key, enabled, description FROM feature_flags ORDER BY key`);
  const users = await query(
    `SELECT id, email, role, status, plan, credit_balance, created_at, last_login_at FROM users ORDER BY created_at DESC LIMIT 25`,
  );

  return ok({
    counts,
    recentJobs,
    recentAudit,
    flags,
    users,
    providers: providerCatalogue(),
    active: activeProviders(),
  });
});
