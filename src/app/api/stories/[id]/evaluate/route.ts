import { assertCsrf, notFound, ok, requireUser, route } from "@/lib/api";
import { queryOne } from "@/lib/db/pool";
import { checkContinuity } from "@/lib/story/continuity";
import { evaluateStory } from "@/lib/story/evaluate";
import { storyConfigSchema } from "@/lib/story/config";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const story = await queryOne<{ body: string; config: Record<string, unknown> }>(
    `SELECT body, config FROM stories WHERE id = $1 AND owner_id = $2`,
    [id, user.id],
  );
  if (!story) throw notFound("Story not found.");
  const cfg = storyConfigSchema.safeParse(story.config);
  if (!cfg.success) throw notFound("Story configuration is incomplete.");
  const evaluation = evaluateStory(story.body, cfg.data);
  const continuity = checkContinuity(story.body, {
    characters: cfg.data.characters.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean),
    perspective: cfg.data.perspective,
  });
  await queryOne(`UPDATE stories SET evaluation = $3, continuity = $4 WHERE id = $1 AND owner_id = $2`, [
    id,
    user.id,
    JSON.stringify(evaluation),
    JSON.stringify(continuity),
  ]);
  return ok({ evaluation, continuity });
});
