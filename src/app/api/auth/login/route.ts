import { enforceRateLimit, ok, readJson, route, HttpError } from "@/lib/api";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, requestMeta } from "@/lib/auth/session";
import { queryOne } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { loginSchema } from "@/lib/validation/schemas";

// A real hash of a random value: verifying against it keeps the timing of a
// missing account indistinguishable from a wrong password.
let dummyHash: string | null = null;

export const POST = route(async (req: Request) => {
  const body = await readJson(req, loginSchema);
  await enforceRateLimit("login", 10, 900);
  await enforceRateLimit("login-email", 8, 900, body.email);
  const meta = await requestMeta();

  const row = await queryOne<{ id: string; email: string; password_hash: string | null; role: "user" | "admin"; status: string }>(
    "SELECT id, email, password_hash, role, status FROM users WHERE lower(email) = lower($1)",
    [body.email],
  );

  if (!dummyHash) dummyHash = await hashPassword("not-a-real-password-placeholder");
  const passwordOk = row?.password_hash
    ? await verifyPassword(body.password, row.password_hash)
    : (await verifyPassword(body.password, dummyHash), false);

  if (!row || !passwordOk) {
    await audit({ action: "auth.login_failed", actorId: row?.id ?? null, ip: meta.ip, userAgent: meta.userAgent, meta: { email: body.email } });
    throw new HttpError(401, "invalid_credentials", "Email or password is incorrect.");
  }
  if (row.status !== "active") {
    throw new HttpError(403, "account_inactive", "This account is not active. Contact support.");
  }

  await queryOne("UPDATE users SET last_login_at = now() WHERE id = $1", [row.id]);
  const session = await createSession(row.id, meta);
  await audit({ action: "auth.login", actorId: row.id, actorRole: row.role, ip: meta.ip, userAgent: meta.userAgent });
  return ok({ id: row.id, email: row.email, csrfToken: session.csrfToken });
});
