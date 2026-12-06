import { HttpError } from "@/lib/api";

/**
 * Turns raw PostgreSQL / socket failures into something a human can act on.
 *
 * A fresh deployment that skipped migrations, or a free database that is asleep,
 * must say so — "Something went wrong" is how a two-minute fix becomes a
 * support thread.
 */
export function friendlyDbError(err: unknown): HttpError | null {
  const code = (err as { code?: string })?.code;
  const message = (err as Error)?.message ?? "";

  if (code === "42P01") {
    return new HttpError(
      503,
      "schema_not_initialised",
      "The database is reachable but empty. Run `npm run db:migrate` (or set MIGRATE_ON_BOOT=1) to create the schema.",
    );
  }
  if (code === "3D000") {
    return new HttpError(503, "database_missing", "The database named in DATABASE_URL does not exist. Create it, then run migrations.");
  }
  if (code === "28P01" || code === "28000") {
    return new HttpError(503, "db_auth_failed", "The database rejected the credentials in DATABASE_URL.");
  }
  if (code === "53300") {
    return new HttpError(503, "db_busy", "The database is at its connection limit. Reduce PG_POOL_MAX or use a pooled connection string.");
  }
  if (code === "57P03" || code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "ETIMEDOUT" || code === "EHOSTUNREACH") {
    return new HttpError(
      503,
      "db_unreachable",
      "The database could not be reached. Check DATABASE_URL, and whether the database is paused (free tiers sleep when idle).",
    );
  }
  if (/timeout exceeded when trying to connect|Connection terminated/i.test(message)) {
    return new HttpError(503, "db_unreachable", "Connecting to the database timed out. It may be paused or the network may be blocking it.");
  }
  return null;
}

/** Postgres codes that mean "your data is fine, the server is not ready". */
export const TRANSIENT_DB_CODES = new Set(["42P01", "3D000", "28P01", "28000", "53300", "57P03", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT"]);
