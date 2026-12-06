import { assertCsrf, badRequest, notFound, ok, readJson, requireUser, route } from "@/lib/api";
import { z } from "zod";
import { query, queryOne, withTx } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const GET = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const owned = await queryOne(`SELECT id FROM stories WHERE id = $1 AND owner_id = $2`, [id, user.id]);
  if (!owned) throw notFound("Story not found.");
  const versions = await query(
    `SELECT version, change_summary, created_at, length(body) AS chars
       FROM story_versions WHERE story_id = $1 ORDER BY version DESC LIMIT 50`,
    [id],
  );
  return ok({ versions });
});

const restoreSchema = z.object({ version: z.number().int().min(1) });

/** Restoring also snapshots the current text, so it is reversible. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const { version } = await readJson(req, restoreSchema);

  const result = await withTx(async (c) => {
    const story = await c.query<{ body: string; version: number; outline: unknown[] }>(
      `SELECT body, version, outline FROM stories WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
      [id, user.id],
    );
    const current = story.rows[0];
    if (!current) return null;
    const target = await c.query<{ body: string; outline: unknown[] }>(
      `SELECT body, outline FROM story_versions WHERE story_id = $1 AND version = $2`,
      [id, version],
    );
    const targetRow = target.rows[0];
    if (!targetRow) return { missing: true as const };

    const next = current.version + 1;
    await c.query(
      `INSERT INTO story_versions (story_id, owner_id, version, body, outline, change_summary, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$2)`,
      [id, user.id, next, current.body, JSON.stringify(current.outline), `Snapshot before restoring v${version}`],
    );
    await c.query(`UPDATE stories SET body = $3, version = $4 WHERE id = $1 AND owner_id = $2`, [
      id,
      user.id,
      targetRow.body,
      next,
    ]);
    return { restored: version, version: next, body: targetRow.body };
  });

  if (!result) throw notFound("Story not found.");
  if ("missing" in result) throw badRequest("That version does not exist.");
  await audit({ action: "story.restore", actorId: user.id, targetType: "story", targetId: id, meta: { from: version } });
  return ok(result);
});
