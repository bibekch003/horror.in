import { env } from "@/lib/env";
import { runMigrations } from "@/lib/db/migrate";

async function main() {
  const target = process.env.DATABASE_URL ?? env().DATABASE_URL;
  const { applied, skipped } = await runMigrations(target);
  if (applied.length === 0) {
    console.log(`No pending migrations (${skipped.length} already applied).`);
  } else {
    console.log(`Applied ${applied.length} migration(s):`);
    for (const file of applied) console.log(`  + ${file}`);
  }
}

main().catch((err) => {
  console.error(`Migration failed: ${(err as Error).message}`);
  process.exit(1);
});
