/**
 * Runs once when the Next.js server starts (not during `next build`).
 *
 * Deploying a fresh copy used to require remembering `npm run db:migrate`
 * separately; forgetting it produced 500s on every page. Migrations are
 * idempotent and take an advisory lock, so running them at boot is safe even
 * with several instances starting at once. Set MIGRATE_ON_BOOT=0 to opt out
 * (for example when a release pipeline already migrates).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.MIGRATE_ON_BOOT === "0") return;

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error(
      JSON.stringify({ level: "error", msg: "DATABASE_URL is not set — the app will start but every data request will fail." }),
    );
    return;
  }

  try {
    const { runMigrations } = await import("@/lib/db/migrate");
    const { applied } = await runMigrations(url);
    console.log(
      JSON.stringify({ level: "info", msg: "database ready", migrationsApplied: applied.length }),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "automatic migration failed — run `npm run db:migrate` manually and check DATABASE_URL",
        error: (err as Error).message,
      }),
    );
  }
}
