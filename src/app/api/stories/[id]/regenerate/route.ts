import { assertCsrf, badRequest, enforceRateLimit, notFound, ok, readJson, requireUser, route } from "@/lib/api";
import { queryOne, withTx } from "@/lib/db/pool";
import { storyConfigSchema } from "@/lib/story/config";
import { generateLocalStory } from "@/lib/story/engine";
import { audit } from "@/lib/security/audit";
import { regenerateSectionSchema } from "@/lib/validation/schemas";

interface Ctx {
  params: Promise<{ id: string }>;
}

/** Replaces exactly one section; every other section is left untouched. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  await enforceRateLimit("story-regenerate", 40, 3600, user.id);
  const { id } = await ctx.params;
  const body = await readJson(req, regenerateSectionSchema);

  const story = await queryOne<{ body: string; config: Record<string, unknown>; version: number; outline: unknown[] }>(
    `SELECT body, config, version, outline FROM stories WHERE id = $1 AND owner_id = $2`,
    [id, user.id],
  );
  if (!story) throw notFound("Story not found.");

  const cfg = storyConfigSchema.safeParse(story.config);
  if (!cfg.success) throw badRequest("This story's configuration is not readable, so it cannot be regenerated.");

  const parts = story.body.split(/^##\s+/m).filter((p) => p.trim());
  if (body.sectionIndex >= parts.length) throw badRequest("That section does not exist.");

  // Fresh seed per attempt so repeat clicks produce a different result.
  const salt = `${Date.now()}-${body.sectionIndex}-${body.instruction ?? ""}`;
  const fresh = generateLocalStory(cfg.data, `regen-${salt}`);
  const replacement = fresh.sections[body.sectionIndex];
  if (!replacement) throw badRequest("The engine could not rebuild that section.");

  const original = parts[body.sectionIndex] ?? "";
  const nl = original.indexOf("\n");
  const title = (nl === -1 ? original : original.slice(0, nl)).trim();
  parts[body.sectionIndex] = `${title}\n\n${replacement.narration}`;
  const nextBody = parts.map((p) => `## ${p.replace(/^##\s+/, "")}`).join("\n\n");

  const version = await withTx(async (c) => {
    const next = story.version + 1;
    await c.query(
      `INSERT INTO story_versions (story_id, owner_id, version, body, outline, change_summary, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$2)`,
      [id, user.id, next, nextBody, JSON.stringify(story.outline), `Regenerated section ${body.sectionIndex + 1}`],
    );
    const res = await c.query<{ version: number }>(
      `UPDATE stories SET body = $3, version = $4, updated_at = now() WHERE id = $1 AND owner_id = $2 RETURNING version`,
      [id, user.id, nextBody, next],
    );
    return res.rows[0]?.version ?? next;
  });

  await audit({ action: "story.update", actorId: user.id, targetType: "story", targetId: id, meta: { regenerated: body.sectionIndex } });
  return ok({ body: nextBody, version, section: parts[body.sectionIndex] });
});
