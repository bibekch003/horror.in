import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { env, secureCookies } from "@/lib/env";
import { queryOne, withTx } from "@/lib/db/pool";

export const SESSION_COOKIE = "horrify_session";
export const CSRF_COOKIE = "horrify_csrf";

export interface SessionUser {
  id: string;
  email: string;
  role: "user" | "admin";
  status: "active" | "suspended" | "pending";
  plan: string;
  creditBalance: number;
  displayName: string;
  isGuest: boolean;
}

export interface Session {
  id: string;
  userId: string;
  csrfToken: string;
  expiresAt: Date;
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export async function createSession(userId: string, opts: { userAgent?: string; ip?: string } = {}) {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const ttlMs = env().SESSION_TTL_HOURS * 3600_000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO sessions (user_id, token_hash, csrf_token, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [userId, sha256(token), csrfToken, opts.userAgent?.slice(0, 400) ?? null, opts.ip ?? null, expiresAt],
  );
  const jar = await cookies();
  const secure = secureCookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: expiresAt,
  });
  // Readable by JS on purpose: double-submit CSRF token, not a credential.
  jar.set(CSRF_COOKIE, csrfToken, { httpOnly: false, sameSite: "lax", secure, path: "/", expires: expiresAt });
  return { sessionId: row?.id ?? null, csrfToken };
}

export async function destroyCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await withTx(async (c) => {
      await c.query("UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL", [sha256(token)]);
    });
  }
  jar.delete(SESSION_COOKIE);
  jar.delete(CSRF_COOKIE);
}

export async function getSession(): Promise<{ session: Session; user: SessionUser } | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await queryOne<{
    id: string;
    user_id: string;
    csrf_token: string;
    expires_at: Date;
    email: string;
    role: "user" | "admin";
    status: "active" | "suspended" | "pending";
    plan: string;
    credit_balance: number;
    display_name: string | null;
    is_guest: boolean;
  }>(
    `SELECT s.id, s.user_id, s.csrf_token, s.expires_at,
            u.email, u.role, u.status, u.plan, u.credit_balance, u.is_guest,
            p.display_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [sha256(token)],
  );
  if (!row) return null;
  if (row.status !== "active") return null;
  // Touch last_seen_at at most every 5 minutes to avoid a write per request.
  await queryOne(
    `UPDATE sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '5 minutes'`,
    [row.id],
  );
  return {
    session: { id: row.id, userId: row.user_id, csrfToken: row.csrf_token, expiresAt: row.expires_at },
    user: {
      id: row.user_id,
      email: row.email,
      role: row.role,
      status: row.status,
      plan: row.plan,
      creditBalance: row.credit_balance,
      displayName: row.display_name ?? row.email.split("@")[0] ?? "Creator",
      isGuest: row.is_guest ?? false,
    },
  };
}

export async function requestMeta() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return {
    userAgent: h.get("user-agent") ?? undefined,
    ip: forwarded?.split(",")[0]?.trim() ?? undefined,
  };
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
