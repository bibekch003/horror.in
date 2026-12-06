import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

/**
 * Minimal, portable migration runner.
 * - migrations are plain .sql files applied in filename order
 * - each file runs in its own transaction
 * - applied ids are recorded in schema_migrations
 * It is intentionally dependency-free so the same code path works in CI,
 * in Docker, and against any managed PostgreSQL.
 */
export async function runMigrations(databaseUrl: string, dir = path.join(process.cwd(), "db", "migrations")) {
  const client = new Client({ connectionString: databaseUrl, application_name: "horrify-migrate" });
  await client.connect();
  const applied: string[] = [];
  const skipped: string[] = [];
  try {
    // A stable advisory key: several instances may boot at the same time.
    await client.query("SELECT pg_advisory_lock(48202931)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    const done = new Set((await client.query<{ id: string }>("SELECT id FROM schema_migrations")).rows.map((r) => r.id));
    for (const file of files) {
      if (done.has(file)) {
        skipped.push(file);
        continue;
      }
      const sql = await readFile(path.join(dir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock(48202931)");
    } catch {
      /* connection already gone */
    }
    await client.end();
  }
  return { applied, skipped };
}
