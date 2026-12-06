import { assertCsrf, badRequest, created, ok, readJson, requireUser, route } from "@/lib/api";
import { query } from "@/lib/db/pool";
import { VOICE_PRESETS, findPreset } from "@/lib/voice/presets";
import { voiceProfileSchema } from "@/lib/validation/schemas";

export const GET = route(async () => {
  const { user } = await requireUser();
  const profiles = await query(
    `SELECT id, name, provider, provider_voice, language, accent, gender, speed, pitch, style, is_default, created_at
       FROM voice_profiles WHERE owner_id = $1 ORDER BY created_at ASC`,
    [user.id],
  );
  return ok({ presets: VOICE_PRESETS, profiles });
});

export const POST = route(async (req: Request) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const body = await readJson(req, voiceProfileSchema);
  if (body.provider === "local-preview" && !findPreset(body.providerVoice)) {
    throw badRequest("Unknown built-in voice. Pick one of the listed presets.");
  }
  const rows = await query<{ id: string }>(
    `INSERT INTO voice_profiles (owner_id, name, provider, provider_voice, language, accent, gender, speed, pitch, style)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [user.id, body.name, body.provider, body.providerVoice, body.language, body.accent, body.gender, body.speed, body.pitch, body.style],
  );
  return created({ id: rows[0]?.id });
});
