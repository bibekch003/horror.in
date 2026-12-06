import { assertCsrf, created, ok, readJson, requireUser, route } from "@/lib/api";
import { createHash } from "node:crypto";
import { query, queryOne } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { referenceUploadSchema } from "@/lib/validation/schemas";

export const GET = route(async (req: Request) => {
  const { user } = await requireUser();
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const rows = await query(
    `SELECT r.id, r.title, r.source_type, r.url, r.licence, r.attribution, r.status, r.created_at,
            (SELECT count(*)::int FROM knowledge_entries k WHERE k.source_id = r.id) AS entry_count
       FROM reference_sources r
      WHERE (r.owner_id IS NULL OR r.owner_id = $1)
        AND ($2 = '' OR r.title ILIKE '%' || $2 || '%' OR r.licence ILIKE '%' || $2 || '%')
      ORDER BY r.created_at DESC LIMIT 60`,
    [user.id, q],
  );
  const approved = await query(
    `SELECT id, kind, title, content, tags FROM knowledge_entries
      WHERE approved = true AND (owner_id IS NULL OR owner_id = $1) ORDER BY created_at ASC LIMIT 40`,
    [user.id],
  );
  return ok({ sources: rows, knowledge: approved });
});

/**
 * New material enters a review queue. Nothing is used for generation until an
 * administrator approves it, which is what keeps unlicensed text out of the
 * production knowledge base.
 */
export const POST = route(async (req: Request) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const body = await readJson(req, referenceUploadSchema);

  const hash = body.content ? createHash("sha256").update(body.content).digest("hex") : null;
  if (hash) {
    const dupe = await queryOne<{ id: string }>(`SELECT id FROM reference_sources WHERE content_hash = $1`, [hash]);
    if (dupe) {
      return ok({ id: dupe.id, status: "pending_review", duplicated: true });
    }
  }

  const rows = await query<{ id: string }>(
    `INSERT INTO reference_sources (owner_id, title, source_type, url, licence, attribution, content_hash, content, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending_review') RETURNING id`,
    [user.id, body.title, body.sourceType, body.url ?? null, body.licence, body.attribution ?? null, hash, body.content ?? null],
  );
  await audit({ action: "asset.upload", actorId: user.id, targetType: "reference_source", targetId: rows[0]?.id, meta: { licence: body.licence } });
  return created({ id: rows[0]?.id, status: "pending_review" });
});
