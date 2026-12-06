import { assertCsrf, ok, requireUser, route } from "@/lib/api";
import { query, queryOne } from "@/lib/db/pool";

export const GET = route(async () => {
  const { user } = await requireUser();
  const rows = await query(
    `SELECT id, kind, title, body, link, read_at, created_at FROM notifications
      WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 30`,
    [user.id],
  );
  return ok({ notifications: rows });
});

export const POST = route(async (req: Request) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  await queryOne(`UPDATE notifications SET read_at = now() WHERE owner_id = $1 AND read_at IS NULL`, [user.id]);
  return ok({ markedRead: true });
});
