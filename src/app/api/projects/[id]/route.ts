import { assertCsrf, notFound, ok, readJson, requireUser, route } from "@/lib/api";
import { query, queryOne, withTx } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { updateProjectSchema } from "@/lib/validation/schemas";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const GET = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const project = await queryOne(
    `SELECT * FROM projects WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
    [id, user.id],
  );
  if (!project) throw notFound("Project not found.");
  const stories = await query(
    `SELECT id, title, logline, genre, word_count, status, engine, version, updated_at, evaluation
       FROM stories WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC`,
    [id, user.id],
  );
  const scenes = await query(
    `SELECT id, story_id, position, title, narration, visual_prompt, duration_seconds, image_key, audio_key, status
       FROM scenes WHERE project_id = $1 AND owner_id = $2 ORDER BY position ASC`,
    [id, user.id],
  );
  const jobs = await query(
    `SELECT id, kind, status, progress, error, created_at, finished_at FROM generation_jobs
      WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 12`,
    [id, user.id],
  );
  const exports = await query(
    `SELECT id, profile, status, storage_key, duration_seconds, size_bytes, created_at, error
       FROM video_exports WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 10`,
    [id, user.id],
  );
  return ok({ project, stories, scenes, jobs, exports });
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const body = await readJson(req, updateProjectSchema);
  const patch = await withTx(async (c) => {
    const res = await c.query(
      `UPDATE projects SET
         title = coalesce($3, title),
         description = coalesce($4, description),
         genre = coalesce($5, genre),
         format = coalesce($6, format),
         status = coalesce($7, status)
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [id, user.id, body.title ?? null, body.description ?? null, body.genre ?? null, body.format ?? null, body.status ?? null],
    );
    return res.rows[0] ?? null;
  });
  if (!patch) throw notFound("Project not found.");
  await audit({ action: "project.update", actorId: user.id, targetType: "project", targetId: id, meta: { fields: Object.keys(body) } });
  return ok({ updated: true });
});

/** Soft delete — content is recoverable for 30 days by an administrator. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const row = await queryOne<{ id: string }>(
    `UPDATE projects SET deleted_at = now(), status = 'archived'
      WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL RETURNING id`,
    [id, user.id],
  );
  if (!row) throw notFound("Project not found.");
  await audit({ action: "project.delete", actorId: user.id, targetType: "project", targetId: id });
  return ok({ deleted: true });
});
