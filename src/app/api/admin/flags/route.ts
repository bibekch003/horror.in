import { assertCsrf, ok, readJson, requireAdmin, route } from "@/lib/api";
import { queryOne } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { flagUpdateSchema } from "@/lib/validation/schemas";

export const POST = route(async (req: Request) => {
  const { user: admin, session } = await requireAdmin();
  await assertCsrf(req, session);
  const body = await readJson(req, flagUpdateSchema);
  await queryOne(`UPDATE feature_flags SET enabled = $2, updated_at = now() WHERE key = $1`, [body.key, body.enabled]);
  await audit({ action: "admin.flag_update", actorId: admin.id, actorRole: "admin", targetType: "feature_flag", targetId: body.key, meta: { enabled: body.enabled } });
  return ok({ key: body.key, enabled: body.enabled });
});
