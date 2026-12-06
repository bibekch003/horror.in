import { Client } from "pg";
import { env } from "@/lib/env";

/** Read-only operational snapshot: safe to run against production. */
async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL ?? env().DATABASE_URL });
  await client.connect();
  try {
    const migrations = await client.query<{ id: string; applied_at: string }>(
      "SELECT id, applied_at FROM schema_migrations ORDER BY id",
    );
    console.log(`Applied migrations: ${migrations.rowCount}`);
    for (const row of migrations.rows) console.log(`  ${row.id}  ${new Date(row.applied_at).toISOString()}`);

    const counts = await client.query<{ table: string; rows: string }>(`
      SELECT 'users' AS table, count(*)::text AS rows FROM users
      UNION ALL SELECT 'projects', count(*)::text FROM projects
      UNION ALL SELECT 'stories', count(*)::text FROM stories
      UNION ALL SELECT 'scenes', count(*)::text FROM scenes
      UNION ALL SELECT 'jobs', count(*)::text FROM generation_jobs
      UNION ALL SELECT 'exports', count(*)::text FROM video_exports
    `);
    console.log("\nRow counts:");
    for (const row of counts.rows) console.log(`  ${row.table.padEnd(10)} ${row.rows}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(`Status check failed: ${(err as Error).message}`);
  process.exit(1);
});
