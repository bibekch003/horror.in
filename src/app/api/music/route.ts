import { z } from "zod";
import { assertCsrf, created, ok, readJson, requireUser, route } from "@/lib/api";
import { query } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { MUSIC_CATEGORIES, SFX_CATEGORIES } from "@/lib/music/categories";

export const GET = route(async (req: Request) => {
  const { user } = await requireUser();
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const category = url.searchParams.get("category");
  const q = url.searchParams.get("q");
  const rows = await query(
    `SELECT id, title, kind, category, mood, duration_seconds, licence_type, licence_url, attribution,
            commercial_use, verified, source_url, storage_key
       FROM music_assets
      WHERE (owner_id IS NULL OR owner_id = $1)
        AND ($2::text IS NULL OR kind = $2)
        AND ($3::text IS NULL OR category = $3)
        AND ($4::text IS NULL OR title ILIKE '%' || $4 || '%' OR category ILIKE '%' || $4 || '%')
      ORDER BY verified DESC, title ASC
      LIMIT 100`,
    [user.id, kind, category, q],
  );
  return ok({ tracks: rows, musicCategories: MUSIC_CATEGORIES, sfxCategories: SFX_CATEGORIES });
});

const importSchema = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(["music", "sfx"]),
  category: z.string().trim().min(2).max(40),
  mood: z.array(z.string().trim().max(30)).max(6).default([]),
  sourceUrl: z.string().url().max(500).optional(),
  storageKey: z.string().trim().max(300).optional(),
  durationSeconds: z.number().min(0).max(7200).optional(),
  licenceType: z.string().trim().min(2).max(60),
  licenceUrl: z.string().url().max(500).optional(),
  attribution: z.string().trim().max(300).optional(),
  commercialUse: z.boolean().default(false),
});

/**
 * Importing your own audio never claims a licence is verified. Verification is
 * a separate, admin-only step — see /api/admin/flags and docs/LICENSING.md.
 */
export const POST = route(async (req: Request) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const body = await readJson(req, importSchema);
  const rows = await query<{ id: string }>(
    `INSERT INTO music_assets
       (owner_id, title, kind, category, mood, source_url, storage_key, duration_seconds,
        licence_type, licence_url, attribution, commercial_use, verified)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false) RETURNING id`,
    [
      user.id, body.title, body.kind, body.category, body.mood, body.sourceUrl ?? null,
      body.storageKey ?? null, body.durationSeconds ?? null, body.licenceType,
      body.licenceUrl ?? null, body.attribution ?? null, body.commercialUse,
    ],
  );
  await audit({ action: "asset.upload", actorId: user.id, targetType: "music_asset", targetId: rows[0]?.id, meta: { licence: body.licenceType } });
  return created({ id: rows[0]?.id, verified: false, note: "Licence recorded as unverified until an administrator reviews it." });
});
