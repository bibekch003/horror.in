import { z } from "zod";
import { assertCsrf, badRequest, enforceRateLimit, notFound, ok, readJson, requireUser, route, HttpError } from "@/lib/api";
import { query, queryOne } from "@/lib/db/pool";
import { enqueueJob, type JobKind } from "@/lib/jobs";
import { findPreset } from "@/lib/voice/presets";
import { audit } from "@/lib/security/audit";
import { narrationRequestSchema, renderRequestSchema, shortsRequestSchema, thumbnailRequestSchema } from "@/lib/validation/schemas";

interface Ctx {
  params: Promise<{ id: string }>;
}

const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("narration"), options: narrationRequestSchema.default({}) }),
  z.object({ kind: z.literal("image"), options: z.object({ sceneIds: z.array(z.string().uuid()).max(60).optional() }).default({}) }),
  z.object({ kind: z.literal("render"), options: renderRequestSchema }),
  z.object({ kind: z.literal("subtitles"), options: z.object({ format: z.enum(["srt", "vtt"]).default("srt") }).default({ format: "srt" }) }),
  z.object({ kind: z.literal("shorts"), options: shortsRequestSchema.default({ count: 3 }) }),
  z.object({ kind: z.literal("thumbnail"), options: thumbnailRequestSchema }),
  z.object({ kind: z.literal("music_match"), options: z.object({ mood: z.string().max(60).optional() }).default({}) }),
]);

/** Media work is only ever queued here — never executed inside the request. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  await enforceRateLimit("job-enqueue", 60, 3600, user.id);
  const { id } = await ctx.params;
  const body = await readJson(req, bodySchema);

  const project = await queryOne<{ id: string }>(
    `SELECT id FROM projects WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
    [id, user.id],
  );
  if (!project) throw notFound("Project not found.");

  const story = await queryOne<{ id: string; title: string }>(
    `SELECT id, title FROM stories WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [id, user.id],
  );

  if (["narration", "image", "render", "subtitles"].includes(body.kind) && !story) {
    throw badRequest("Generate a story before queueing media work.");
  }

  const sceneCount = story
    ? (await queryOne<{ count: string }>(`SELECT count(*)::text AS count FROM scenes WHERE story_id = $1`, [story.id]))?.count ?? "0"
    : "0";

  let payload: Record<string, unknown> = { ...body.options };
  if (body.kind === "narration") {
    const voiceId = "voiceProfileId" in body.options ? body.options.voiceProfileId : undefined;
    const presetId = "presetId" in body.options ? body.options.presetId : undefined;
    const chosenPreset = presetId ? findPreset(presetId) : undefined;
    const profile = voiceId
      ? await queryOne<{
          provider: string;
          provider_voice: string;
          language: string;
          accent: string;
          gender: string;
          speed: string;
          pitch: string;
          style: string;
        }>(`SELECT * FROM voice_profiles WHERE id = $1 AND owner_id = $2`, [voiceId, user.id])
      : null;
    if (voiceId && !profile) throw notFound("Voice profile not found.");
    const preset = findPreset(profile?.provider_voice ?? "narrator-deep");
    payload = {
      ...payload,
      storyId: story?.id,
      projectId: id,
      voice: profile
        ? {
            provider: profile.provider,
            voice: profile.provider_voice,
            language: profile.language,
            accent: profile.accent,
            gender: profile.gender,
            speed: Number(profile.speed),
            pitch: Number(profile.pitch),
            style: profile.style,
            breathiness: preset?.breathiness ?? 0.25,
          }
        : {
            provider: "local-preview",
            voice: chosenPreset?.id ?? "narrator-deep",
            language: chosenPreset?.language ?? "en",
            accent: chosenPreset?.accent ?? "neutral",
            gender: chosenPreset?.gender ?? "male",
            speed: chosenPreset?.speed ?? preset?.speed ?? 0.92,
            pitch: chosenPreset?.pitch ?? preset?.pitch ?? 0.82,
            style: "calm",
            breathiness: chosenPreset?.breathiness ?? preset?.breathiness ?? 0.25,
          },
    };
  }
  if (body.kind === "render") {
    payload = { ...payload, storyId: story?.id, projectId: id, sceneCount: Number(sceneCount) };
  }
  if (body.kind === "image") {
    payload = { ...payload, storyId: story?.id, projectId: id };
  }
  if (body.kind === "subtitles") {
    payload = { ...payload, storyId: story?.id, projectId: id };
  }
  if (body.kind === "shorts" || body.kind === "thumbnail") {
    payload = { ...payload, storyId: story?.id, projectId: id, title: story?.title ?? "" };
  }

  if (user.creditBalance < 1) {
    throw new HttpError(402, "insufficient_credits", "No credits left for new generation work.");
  }

  // A 2-minute bucket makes double-clicks idempotent without blocking a
  // deliberate second run later.
  const bucket = Math.floor(Date.now() / 120_000);
  const { job, deduplicated } = await enqueueJob({
    ownerId: user.id,
    projectId: id,
    kind: body.kind as JobKind,
    payload,
    idempotencyKey: `${body.kind}:${id}:${bucket}`,
  });

  await audit({
    action: "job.enqueue",
    actorId: user.id,
    targetType: "job",
    targetId: job.id,
    meta: { kind: body.kind, deduplicated },
  });

  return ok({ job, deduplicated });
});

export const GET = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireUser();
  const { id } = await ctx.params;
  const jobs = await query(
    `SELECT id, kind, status, progress, error, created_at, finished_at
       FROM generation_jobs WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 25`,
    [id, user.id],
  );
  return ok({ jobs });
});
