import { assertCsrf, enforceRateLimit, notFound, ok, readJson, requireUser, route, HttpError } from "@/lib/api";
import { queryOne, withTx } from "@/lib/db/pool";
import { generateStory } from "@/lib/story";
import { checkContinuity } from "@/lib/story/continuity";
import { evaluateStory } from "@/lib/story/evaluate";
import { wordCount } from "@/lib/util/text";
import { audit } from "@/lib/security/audit";
import { generateStorySchema } from "@/lib/validation/schemas";

interface Ctx {
  params: Promise<{ id: string }>;
}

/**
 * Generates a story and its scene plan.
 *
 * The local engine returns in well under a second; an external LLM can take
 * ~30s, so the request carries a hard budget and the UI shows a live state.
 * Long media work is never done here — it is queued for the worker.
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  await enforceRateLimit("story-generate", 12, 3600, user.id);
  const { id } = await ctx.params;
  const body = await readJson(req, generateStorySchema);

  const project = await queryOne<{ id: string; title: string }>(
    `SELECT id, title FROM projects WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
    [id, user.id],
  );
  if (!project) throw notFound("Project not found.");

  if (user.creditBalance < 1) {
    throw new HttpError(402, "insufficient_credits", "You have no generation credits left on the free plan.");
  }

  const started = Date.now();
  const outcome = await generateStory(body.config, { preferProvider: body.preferProvider });
  const { story, scenes, engine, fallbackReason } = outcome;

  const evaluation = evaluateStory(story.body, body.config);
  const continuity = checkContinuity(story.body, {
    characters: body.config.characters.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean),
    perspective: body.config.perspective,
  });

  const saved = await withTx(async (c) => {
    // Credit spend and story insert commit together: no free retries, no
    // charge without a story.
    const spend = await c.query<{ credit_balance: number }>(
      `UPDATE users SET credit_balance = credit_balance - 1
        WHERE id = $1 AND credit_balance >= 1 RETURNING credit_balance`,
      [user.id],
    );
    const balance = spend.rows[0]?.credit_balance;
    if (balance === undefined) throw new HttpError(402, "insufficient_credits", "Not enough credits.");

    const storyRow = await c.query<{ id: string }>(
      `INSERT INTO stories (project_id, owner_id, title, logline, genre, config, outline, body, word_count, engine, status, evaluation, continuity, engine_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ready',$11,$12,$13)
       RETURNING id`,
      [
        project.id,
        user.id,
        story.title,
        story.logline,
        body.config.genre,
        JSON.stringify(body.config),
        JSON.stringify(story.outline),
        story.body,
        wordCount(story.body.replace(/^##.*$/gm, "")),
        engine,
        JSON.stringify(evaluation),
        JSON.stringify(continuity),
        fallbackReason ?? null,
      ],
    );
    const storyId = storyRow.rows[0]?.id;
    if (!storyId) throw new Error("Story insert failed");

    await c.query(
      `INSERT INTO story_versions (story_id, owner_id, version, body, outline, change_summary, created_by)
       VALUES ($1,$2,1,$3,$4,'Initial generation',$2)`,
      [storyId, user.id, story.body, JSON.stringify(story.outline)],
    );

    for (const scene of scenes) {
      await c.query(
        `INSERT INTO scenes (story_id, project_id, owner_id, position, title, narration, visual_prompt, duration_seconds)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [storyId, project.id, user.id, scene.position, scene.title, scene.narration, scene.visualPrompt, scene.durationSeconds],
      );
    }

    await c.query(
      `INSERT INTO usage_ledger (owner_id, delta, balance_after, reason)
       VALUES ($1, -1, $2, 'story.generate')`,
      [user.id, balance],
    );
    await c.query(
      `INSERT INTO notifications (owner_id, kind, title, body, link)
       VALUES ($1,'success','Story ready',$2,$3)`,
      [user.id, `${story.title} — ${story.meta.wordCount} words, ${scenes.length} scenes.`, `/projects/${project.id}`],
    );
    await c.query(`UPDATE projects SET status = 'in_production' WHERE id = $1`, [project.id]);
    return storyId;
  });

  await audit({
    action: "story.generate",
    actorId: user.id,
    targetType: "story",
    targetId: saved,
    meta: { engine, fallback: fallbackReason ?? null, ms: Date.now() - started, words: story.meta.wordCount },
  });

  return ok({
    storyId: saved,
    engine,
    fallbackReason: fallbackReason ?? null,
    title: story.title,
    wordCount: story.meta.wordCount,
    sceneCount: scenes.length,
    evaluation,
    continuity,
    providerConfigured: outcome.providerConfigured,
  });
});
