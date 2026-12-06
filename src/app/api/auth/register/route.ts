import { created, enforceRateLimit, readJson, route, HttpError } from "@/lib/api";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { createSession, requestMeta } from "@/lib/auth/session";
import { withTx } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { registerSchema } from "@/lib/validation/schemas";

export const POST = route(async (req: Request) => {
  await enforceRateLimit("register", 5, 3600);
  const body = await readJson(req, registerSchema);
  const problem = passwordProblem(body.password);
  if (problem) throw new HttpError(422, "weak_password", problem);

  const passwordHash = await hashPassword(body.password);
  const meta = await requestMeta();

  const user = await withTx(async (c) => {
    const existing = await c.query("SELECT id FROM users WHERE lower(email) = lower($1)", [body.email]);
    if (existing.rowCount) throw new HttpError(409, "email_taken", "An account with that email already exists.");
    const res = await c.query<{ id: string; email: string; role: "user" | "admin" }>(
      `INSERT INTO users (email, password_hash, role, credit_balance, plan)
       VALUES ($1, $2, 'user', 60, 'free') RETURNING id, email, role`,
      [body.email, passwordHash],
    );
    const row = res.rows[0];
    if (!row) throw new Error("User insert failed");
    await c.query("INSERT INTO profiles (user_id, display_name) VALUES ($1, $2)", [row.id, body.displayName]);
    await c.query(
      `INSERT INTO notifications (owner_id, kind, title, body, link)
       VALUES ($1, 'info', 'Welcome to HORRIFY AI', 'Start with a story idea — the studio will build the scenes, narration and video plan around it.', '/studio')`,
      [row.id],
    );
    return row;
  });

  await createSession(user.id, meta);
  await audit({ action: "auth.register", actorId: user.id, actorRole: user.role, ip: meta.ip, userAgent: meta.userAgent });
  return created({ id: user.id, email: user.email });
});
