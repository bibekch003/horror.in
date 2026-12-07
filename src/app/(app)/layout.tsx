import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { guestModeEnabled } from "@/lib/auth/guest";
import { queryOne } from "@/lib/db/pool";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const current = await getSession();
  if (!current) {
    // Anonymous use: the route handler provisions a workspace and comes back.
    // With REQUIRE_AUTH=1 this falls through to the sign-in page.
    if (guestModeEnabled()) redirect("/api/guest/start?next=/dashboard");
    redirect("/login");
  }

  const unread = await queryOne<{ count: string }>(
    "SELECT count(*)::text AS count FROM notifications WHERE owner_id = $1 AND read_at IS NULL",
    [current.user.id],
  );

  return (
    <AppShell
      user={{
        id: current.user.id,
        email: current.user.email,
        displayName: current.user.displayName,
        role: current.user.role,
        plan: current.user.plan,
        creditBalance: current.user.creditBalance,
        isGuest: current.user.isGuest ?? false,
      }}
      csrfToken={current.session.csrfToken}
      unread={Number(unread?.count ?? 0)}
    >
      {children}
    </AppShell>
  );
}
