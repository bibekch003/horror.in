import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { env } from "@/lib/env";

/**
 * One pooled connection per process. Next.js hot-reload and route handlers
 * share it through globalThis so development does not exhaust connections.
 */
declare global {
  // eslint-disable-next-line no-var
  var __horrifyPool: Pool | undefined;
}

export function pool(): Pool {
  if (!global.__horrifyPool) {
    const url = env().DATABASE_URL;
    global.__horrifyPool = new Pool({
      connectionString: url,
      // Serverless hosts multiply instances, so keep the per-instance pool small;
      // use a pooled connection string (PgBouncer/Neon pooler) for real traffic.
      max: Number(process.env.PG_POOL_MAX ?? 5),
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 8_000,
      statement_timeout: 20_000,
      keepAlive: true,
      application_name: "horrify-web",
    });
    global.__horrifyPool.on("error", (err) => {
      console.error(JSON.stringify({ level: "error", msg: "pg pool error", error: err.message }));
    });
  }
  return global.__horrifyPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: readonly unknown[] = [],
): Promise<T[]> {
  const res = await pool().query<T>(sql, params as unknown[]);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: readonly unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

/**
 * Runs `fn` inside a transaction. When `userId` is supplied the transaction
 * also sets `app.user_id`, which is what the Row Level Security policies read.
 * SET LOCAL is transaction-scoped, so concurrent requests cannot see each
 * other's identity.
 */
export async function withTx<T>(fn: (c: PoolClient) => Promise<T>, userId?: string | null): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    if (userId) {
      await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    }
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* connection already broken */
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (global.__horrifyPool) {
    await global.__horrifyPool.end();
    global.__horrifyPool = undefined;
  }
}
