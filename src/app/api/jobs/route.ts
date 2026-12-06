import { ok, requireUser, route } from "@/lib/api";
import { query } from "@/lib/db/pool";
import { paginationSchema } from "@/lib/validation/schemas";

export const GET = route(async (req: Request) => {
  const { user } = await requireUser();
  const url = new URL(req.url);
  const { limit, offset } = paginationSchema.parse({
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
  });
  const projectId = url.searchParams.get("projectId");
  const active = url.searchParams.get("active") === "1";
  const rows = await query(
    `SELECT id, project_id, kind, status, progress, error, result, created_at, started_at, finished_at
       FROM generation_jobs
      WHERE owner_id = $1
        AND ($2::uuid IS NULL OR project_id = $2)
        AND ($3::boolean IS NOT TRUE OR status IN ('pending','processing'))
      ORDER BY created_at DESC LIMIT $4 OFFSET $5`,
    [user.id, projectId, active, limit, offset],
  );
  return ok({ jobs: rows });
});
