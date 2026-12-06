#!/usr/bin/env node
/**
 * Pre-flight check for a deployment. Run it wherever the app runs:
 *
 *   node scripts/doctor.mjs
 *
 * It answers "why is my deployment broken" without reading source code.
 */
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import pg from "pg";

const exec = promisify(execFile);
const results = [];
const record = (name, ok, detail, fix) => {
  results.push({ name, ok, detail, fix });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok && fix) console.log(`      fix: ${fix}`);
};

const url = process.env.DATABASE_URL;
record("DATABASE_URL is set", Boolean(url), url ? "present" : "missing", "Set DATABASE_URL to a postgres:// connection string.");
record("APP_URL is set", Boolean(process.env.APP_URL), process.env.APP_URL ?? "missing", "Set APP_URL to the public origin, e.g. https://your-app.vercel.app");

if (url) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 });
  try {
    const t0 = Date.now();
    await client.connect();
    record("database reachable", true, `${Date.now() - t0} ms`);
    const tables = await client.query("SELECT to_regclass('public.users')::text AS users");
    const ready = Boolean(tables.rows[0]?.users);
    record("schema applied", ready, ready ? "users table present" : "users table missing", "Run `npm run db:migrate` (or set MIGRATE_ON_BOOT=1 and restart).");
    if (ready) {
      const applied = await client.query("SELECT count(*)::int AS n FROM schema_migrations");
      record("migrations recorded", applied.rows[0].n > 0, `${applied.rows[0].n} applied`);
      const jobs = await client.query("SELECT count(*) FILTER (WHERE status='pending')::int AS pending, count(*) FILTER (WHERE status='processing')::int AS processing FROM generation_jobs");
      const { pending, processing } = jobs.rows[0];
      record("queue readable", true, `pending=${pending} processing=${processing}`);
      if (pending > 0 && processing === 0) {
        console.log("      note: jobs are queued but no worker is running — start `python3 worker/main.py`.");
      }
    }
  } catch (err) {
    record("database reachable", false, `${err.code ?? ""} ${err.message}`.trim(), "Free tiers pause when idle. Wake the database, or use a paid always-on plan.");
  } finally {
    await client.end().catch(() => {});
  }
}

// Storage writability
const driver = process.env.STORAGE_DRIVER ?? "local";
if (driver === "local") {
  const dir = path.resolve(process.env.STORAGE_LOCAL_DIR ?? "./var/storage");
  try {
    await mkdir(dir, { recursive: true });
    const probe = path.join(dir, ".doctor-probe");
    await writeFile(probe, "ok");
    await rm(probe, { force: true });
    record("storage writable", true, dir);
    if (process.env.VERCEL) {
      record("storage survives redeploys", false, "local storage on serverless is ephemeral", "Use STORAGE_DRIVER=s3 or supabase for anything you want to keep.");
    }
  } catch (err) {
    record("storage writable", false, err.message, "Point STORAGE_LOCAL_DIR at a writable path, or switch to S3/Supabase.");
  }
} else {
  const needed = driver === "s3"
    ? ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]
    : ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "SUPABASE_BUCKET"];
  const missing = needed.filter((k) => !process.env[k]);
  record(`${driver} storage configured`, missing.length === 0, missing.length ? `missing ${missing.join(", ")}` : "ok");
}

// FFmpeg (worker side)
try {
  const { stdout } = await exec(process.env.FFMPEG_BIN ?? "ffmpeg", ["-version"]);
  record("ffmpeg available", true, stdout.split("\n")[0]?.slice(0, 60));
} catch {
  record("ffmpeg available", false, "not found on PATH", "Install ffmpeg or set FFMPEG_BIN. The media worker needs it; the web app does not.");
}

record("node version", Number(process.versions.node.split(".")[0]) >= 20, process.versions.node);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) {
  console.log("\nBlocking issues:");
  for (const f of failed) console.log(`- ${f.name}${f.fix ? `: ${f.fix}` : ""}`);
  process.exit(1);
}
console.log("\nReady. Open /api/health to confirm from the deployed app.");
