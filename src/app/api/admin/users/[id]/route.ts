import { assertCsrf, notFound, ok, readJson, requireAdmin, route, HttpError } from "@/lib/api";
import { withTx } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";
import { adminUserUpdateSchema } from "@/lib/validation/schemas";

interface Ctx {
  params: Promise<{ id: string }>;
}

export const POST = route<Ctx>(async (req, ctx) => {
  const { user: admin, session } = await requireAdmin();
  await assertCsrf(req, session);
  const { id } = await ctx.params;
  const body = await readJson(req, adminUserUpdateSchema);

  if (id === admin.id && (body.role === "user" || body.status === "suspended")) {
    throw new HttpError(400, "bad_request", "You cannot remove your own administrator access.");
  }

  const result = await withTx(async (c) => {
    const target = await c.query<{ credit_balance: number }>(`SELECT credit_balance FROM users WHERE id = $1 FOR UPDATE`, [id]);
    const row = target.rows[0];
    if (!row) return null;

    let balance = row.credit_balance;
    if (typeof body.creditDelta === "number" && body.creditDelta !== 0) {
      const next = balance + body.creditDelta;
      if (next < 0) throw new HttpError(400, "bad_request", "Credit balance cannot go below zero.");
      balance = next;
      await c.query(
        `INSERT INTO usage_ledger (owner_id, delta, balance_after, reason) VALUES ($1,$2,$3,'admin.adjustment')`,
        [id, body.creditDelta, balance],
      );
    }

    await c.query(
      `UPDATE users SET
         role = coalesce($2, role),
         status = coalesce($3, status),
         plan = coalesce($4, plan),
         credit_balance = $5
       WHERE id = $1`,
      [id, body.role ?? null, body.status ?? null, body.plan ?? null, balance],
    );
    return { balance };
  });

  if (!result) throw notFound("User not found.");
  await audit({
    action: "admin.user_update",
    actorId: admin.id,
    actorRole: "admin",
    targetType: "user",
    targetId: id,
    meta: { ...body },
  });
  return ok({ updated: true, creditBalance: result.balance });
});
