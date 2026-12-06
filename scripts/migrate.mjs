#!/usr/bin/env node
/**
 * Portable migration CLI (plain Node ESM, no build step).
 *
 * This is the deployment path used by Docker, CI and `npm run db:migrate`.
 * The same algorithm lives in src/lib/db/migrate.ts, which is what the test
 * suite exercises; both apply the same .sql files in the same order and both
 * record them in schema_migrations, so they are interchangeable.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import pg from "pg";

const dir = path.join(process.cwd(), "db", "migrations");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required.");
  process.exit(2);
}

const client = new pg.Client({ connectionString: url, application_name: "horrify-migrate" });
await client.connect();
let applied = 0;
try {
  await client.query("SELECT pg_advisory_lock(48202931)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await client.query("SELECT id FROM schema_migrations")).rows.map((r) => r.id));
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
      await client.query("COMMIT");
      applied += 1;
      console.log(`  + ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw new Error(`Migration ${file} failed: ${err.message}`);
    }
  }
  console.log(applied === 0 ? `No pending migrations (${done.size} already applied).` : `Applied ${applied} migration(s).`);
} finally {
  try {
    await client.query("SELECT pg_advisory_unlock(48202931)");
  } catch {
    /* connection already closed */
  }
  await client.end();
}
