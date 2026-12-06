import { env } from "@/lib/env";
import { queryOne } from "@/lib/db/pool";

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: Date;
  limit: number;
}

/**
 * Fixed-window counter in PostgreSQL — no extra infrastructure, survives
 * process restarts, and works across all app instances. One atomic upsert
 * per check keeps it cheap.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
  const resetAt = new Date(windowStart.getTime() + windowMs);

  if (env().RATE_LIMIT_DISABLED) {
    return { ok: true, remaining: limit, resetAt, limit };
  }

  const row = await queryOne<{ hits: number }>(
    `INSERT INTO rate_limits (bucket, window_start, hits) VALUES ($1, $2, 1)
     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_limits.hits + 1
     RETURNING hits`,
    [bucket, windowStart],
  );
  const hits = row?.hits ?? 1;
  return { ok: hits <= limit, remaining: Math.max(0, limit - hits), resetAt, limit };
}

/** Housekeeping for expired buckets; safe to call opportunistically. */
export async function pruneRateLimits(): Promise<void> {
  await queryOne("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
}
