import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { createSession, requestMeta, SESSION_COOKIE } from "@/lib/auth/session";
import { queryOne, withTx } from "@/lib/db/pool";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * Anonymous workspaces.
 *
 * When auth is not required, a visitor gets a real user row marked `is_guest`
 * and a normal session cookie. That keeps the entire ownership model intact:
 * RLS, `owner_id` checks and asset keys all behave exactly as they do for a
 * registered account, and two visitors never share data.
 *
 * Turning login back on is one environment variable: REQUIRE_AUTH=1.
 */
export function guestModeEnabled(): boolean {
  try {
    return !env().REQUIRE_AUTH;
  } catch {
    // Unreadable configuration: prefer open access over a crashing page.
    return true;
  }
}

export async function hasSessionCookie(): Promise<boolean> {
  const jar = await cookies();
  return Boolean(jar.get(SESSION_COOKIE)?.value);
}

/**
 * Creates a guest workspace and session. Must run in a Route Handler (it sets
 * cookies, which Server Components are not allowed to do).
 * Returns null when the caller is provisioning too many workspaces.
 */
export async function provisionGuestSession(): Promise<string | null> {
  const meta = await requestMeta();
  const limit = await rateLimit(`guest-provision:${meta.ip ?? "anon"}`, 25, 3600);
  if (!limit.ok) return null;

  const userId = await withTx(async (c) => {
    const email = `guest-${randomUUID()}@guest.local`;
    const res = await c.query<{ id: string }>(
      `INSERT INTO users (email, role, status, plan, credit_balance, is_guest, email_verified)
       VALUES ($1, 'user', 'active', 'free', 60, true, false)
       RETURNING id`,
      [email],
    );
    const id = res.rows[0]?.id;
    if (!id) throw new Error("Guest provisioning failed");
    await c.query(`INSERT INTO profiles (user_id, display_name) VALUES ($1, 'Guest creator')`, [id]);
    await c.query(
      `INSERT INTO notifications (owner_id, kind, title, body, link)
       VALUES ($1, 'info', 'Your workspace is ready', 'Nothing to sign up for — start with a story idea.', '/studio')`,
      [id],
    );
    return id;
  });

  await createSession(userId, meta);
  return userId;
}

/** Housekeeping: remove guests that never created anything. */
export async function pruneEmptyGuests(olderThanDays = 14): Promise<number> {
  const row = await queryOne<{ deleted: string }>(
    `WITH doomed AS (
       DELETE FROM users u
        WHERE u.is_guest
          AND u.created_at < now() - ($1 || ' days')::interval
          AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.owner_id = u.id)
       RETURNING 1
     )
     SELECT count(*)::text AS deleted FROM doomed`,
    [String(olderThanDays)],
  );
  return Number(row?.deleted ?? 0);
}
