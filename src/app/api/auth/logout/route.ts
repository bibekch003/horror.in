import { ok, route } from "@/lib/api";
import { destroyCurrentSession, getSession } from "@/lib/auth/session";
import { audit } from "@/lib/security/audit";

export const POST = route(async () => {
  const current = await getSession();
  await destroyCurrentSession();
  if (current) {
    await audit({ action: "auth.logout", actorId: current.user.id, actorRole: current.user.role });
  }
  return ok({ signedOut: true });
});
