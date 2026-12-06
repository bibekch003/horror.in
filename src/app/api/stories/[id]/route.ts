import { assertCsrf, notFound, ok, readJson, requireUser, route } from "@/lib/api";
import { query, queryOne, withTx } from "@/lib/db/pool";
import { checkContinuity } from "@/lib/story/continuity";
import { evaluateStory } from "@/lib/story/evaluate";
import { storyConfigSchema } from "@/lib/story/config";
import { wordCount } from "@/lib/util/text";
import { audit } from "@/lib/security/audit";
import { updateStorySchema } from "@/lib/validation/schemas";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const GET = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const story = await queryOne(
    `SELECT * FROM stories WHERE id = $1 AND owner_id = $2`,
    [id, user.id],
  );
  if (!story) throw notFound("Story not found.");
  const versions = await query(
    `SELECT version, change_summary, created_at FROM story_versions
      WHERE story_id = $1 ORDER BY version DESC LIMIT 20`,
    [id],
  );
  return ok({ story, versions });
});

/** Saving always snapshots a version first, so an edit is never destructive. */
export const PATCH = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const body = await readJson(req, updateStorySchema);

  const result = await withTx(async (c) => {
    const current = await c.query<{ version: number; body: string; config: Record<string, unknown>; outline: unknown[] }>(
      `SELECT version, body, config, outline FROM stories WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
      [id, user.id],
    );
    const row = current.rows[0];
    if (!row) return null;

    const nextBody = body.body ?? row.body;
    const nextVersion = row.version + 1;

    await c.query(
      `INSERT INTO story_versions (story_id, owner_id, version, body, outline, change_summary, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$2)`,
      [id, user.id, nextVersion, nextBody, JSON.stringify(row.outline), body.changeSummary ?? "Manual edit"],
    );

    const cfg = storyConfigSchema.partial().safeParse(row.config);
    const parsedCfg = storyConfigSchema.safeParse({ ...row.config, genre: (row.config as { genre?: string }).genre ?? "psychological_horror" });
    const evaluation = parsedCfg.success ? evaluateStory(nextBody, parsedCfg.data) : {};
    const continuity = checkContinuity(nextBody, {
      characters: parsedCfg.success ? parsedCfg.data.characters.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean) : [],
      perspective: cfg.success ? cfg.data.perspective : undefined,
    });

    const updated = await c.query(
      `UPDATE stories SET
         title = coalesce($3, title),
         logline = coalesce($4, logline),
         body = $5,
         word_count = $6,
         version = $7,
         evaluation = $8,
         continuity = $9
       WHERE id = $1 AND owner_id = $2
       RETURNING version`,
      [
        id,
        user.id,
        body.title ?? null,
        body.logline ?? null,
        nextBody,
        wordCount(nextBody.replace(/^##.*$/gm, "")),
        nextVersion,
        JSON.stringify(evaluation),
        JSON.stringify(continuity),
      ],
    );
    return { version: updated.rows[0]?.version ?? nextVersion, evaluation, continuity };
  });

  if (!result) throw notFound("Story not found.");
  await audit({ action: "story.update", actorId: user.id, targetType: "story", targetId: id, meta: { version: result.version } });
  return ok(result);
});
