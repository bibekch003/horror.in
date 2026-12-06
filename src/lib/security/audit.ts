import { queryOne } from "@/lib/db/pool";

export type AuditAction =
  | "auth.register"
  | "auth.login"
  | "auth.login_failed"
  | "auth.logout"
  | "project.create"
  | "project.update"
  | "project.delete"
  | "story.generate"
  | "story.update"
  | "story.restore"
  | "job.enqueue"
  | "job.cancel"
  | "asset.upload"
  | "export.render"
  | "admin.user_update"
  | "admin.flag_update"
  | "security.rate_limited"
  | "security.csrf_rejected";

export async function audit(entry: {
  action: AuditAction;
  actorId?: string | null;
  actorRole?: string | null;
  targetType?: string;
  targetId?: string;
  ip?: string | null;
  userAgent?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await queryOne(
      `INSERT INTO audit_logs (actor_id, actor_role, action, target_type, target_id, ip, user_agent, meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        entry.actorId ?? null,
        entry.actorRole ?? null,
        entry.action,
        entry.targetType ?? null,
        entry.targetId ?? null,
        entry.ip ?? null,
        entry.userAgent?.slice(0, 400) ?? null,
        JSON.stringify(entry.meta ?? {}),
      ],
    );
  } catch (err) {
    // Auditing must never break the request, but it must never be silent either.
    console.error(JSON.stringify({ level: "error", msg: "audit write failed", action: entry.action, error: (err as Error).message }));
  }
}
