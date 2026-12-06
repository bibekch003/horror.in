import { assertCsrf, notFound, ok, requireUser, route } from "@/lib/api";
import { queryOne } from "@/lib/db/pool";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const DELETE = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const row = await queryOne<{ id: string }>(
    `DELETE FROM voice_profiles WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, user.id],
  );
  if (!row) throw notFound("Voice profile not found.");
  return ok({ deleted: true });
});

export const POST = route<Ctx>(async (req, ctx) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const row = await queryOne<{ id: string }>(
    `UPDATE voice_profiles SET is_default = true WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [id, user.id],
  );
  if (!row) throw notFound("Voice profile not found.");
  return ok({ isDefault: true });
});
