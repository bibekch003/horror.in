import { created, enforceRateLimit, ok, readJson, requireUser, assertCsrf, route } from "@/lib/api";
import { query } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { createProjectSchema, paginationSchema } from "@/lib/validation/schemas";

export const GET = route(async (req: Request) => {
  const { user } = await requireUser();
  const url = new URL(req.url);
  const { limit, offset } = paginationSchema.parse({
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
  });
  const status = url.searchParams.get("status");
  const rows = await query(
    `SELECT p.id, p.title, p.genre, p.format, p.status, p.updated_at, p.created_at,
            (SELECT count(*)::int FROM stories s WHERE s.project_id = p.id) AS story_count,
            (SELECT count(*)::int FROM scenes sc WHERE sc.project_id = p.id) AS scene_count,
            (SELECT count(*)::int FROM video_exports v WHERE v.project_id = p.id AND v.status = 'ready') AS export_count,
            (SELECT coalesce(sum(a.duration_seconds),0) FROM audio_assets a WHERE a.project_id = p.id) AS audio_seconds
       FROM projects p
      WHERE p.owner_id = $1 AND p.deleted_at IS NULL
        AND ($2::text IS NULL OR p.status = $2)
      ORDER BY p.updated_at DESC
      LIMIT $3 OFFSET $4`,
    [user.id, status, limit, offset],
  );
  return ok({ projects: rows, limit, offset });
});

export const POST = route(async (req: Request) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  await enforceRateLimit("project-create", 30, 3600, user.id);
  const body = await readJson(req, createProjectSchema);
  const rows = await query<{ id: string }>(
    `INSERT INTO projects (owner_id, title, description, genre, format)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [user.id, body.title, body.description ?? null, body.genre, body.format],
  );
  const id = rows[0]?.id;
  await audit({ action: "project.create", actorId: user.id, actorRole: user.role, targetType: "project", targetId: id });
  return created({ id });
});
