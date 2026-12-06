import { ok, route } from "@/lib/api";
import { getSession } from "@/lib/auth/session";

export const GET = route(async () => {
  const current = await getSession();
  if (!current) return ok({ user: null, csrfToken: null });
  return ok({
    user: {
      id: current.user.id,
      email: current.user.email,
      displayName: current.user.displayName,
      role: current.user.role,
      plan: current.user.plan,
      creditBalance: current.user.creditBalance,
    },
    csrfToken: current.session.csrfToken,
  });
});
