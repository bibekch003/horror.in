import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { runMigrations } from "@/lib/db/migrate";
import { enqueueJob } from "@/lib/jobs";
import { query, queryOne, closePool } from "@/lib/db/pool";

const url = process.env.DATABASE_URL;
const APP_ROLE = "horrify_test_app";

async function admin<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function makeUser(email: string): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO users (email, password_hash, credit_balance) VALUES ($1, 'scrypt$1$1$1$x$y', 10) RETURNING id`,
    [email],
  );
  return row!.id;
}

describe.skipIf(!url)("database: migrations and schema", () => {
  beforeAll(async () => {
    await admin(async (c) => {
      await c.query(`DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
          CREATE ROLE ${APP_ROLE} NOLOGIN;
        END IF;
      END $$;`);
    });
    const { applied } = await runMigrations(url!);
    expect(applied.length).toBeGreaterThan(0);
  }, 120_000);

  afterAll(async () => {
    await closePool();
  });

  it("applies every migration exactly once", async () => {
    const second = await runMigrations(url!);
    expect(second.applied).toHaveLength(0);
    expect(second.skipped.length).toBeGreaterThanOrEqual(5);
  });

  it("creates all required tables", async () => {
    const rows = await query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const names = rows.map((r) => r.table_name);
    for (const table of [
      "users", "profiles", "sessions", "projects", "stories", "story_versions", "characters", "scenes",
      "voice_profiles", "audio_assets", "image_assets", "video_exports", "generation_jobs",
      "reference_sources", "knowledge_entries", "asset_licences", "music_assets", "subscriptions",
      "usage_ledger", "notifications", "audit_logs", "rate_limits", "feature_flags", "worker_heartbeats",
    ]) {
      expect(names, `missing table ${table}`).toContain(table);
    }
  });

  it("enables row level security on owner-scoped tables", async () => {
    const rows = await query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class
        WHERE relname IN ('projects','stories','scenes','generation_jobs','notifications','users','sessions')
          AND relkind = 'r'`,
    );
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row.relrowsecurity, `${row.relname} has RLS disabled`).toBe(true);
  });

  it("enforces RLS isolation between two tenants", async () => {
    const alice = await makeUser(`alice-${Date.now()}@example.com`);
    const bob = await makeUser(`bob-${Date.now()}@example.com`);

    await query(`INSERT INTO projects (owner_id, title) VALUES ($1, 'Alice project'), ($2, 'Bob project')`, [alice, bob]);

    const asRole = await admin(async (c) => {
      await c.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE}`);
      await c.query(`GRANT USAGE ON SCHEMA public TO ${APP_ROLE}`);
      await c.query("BEGIN");
      await c.query(`SET LOCAL ROLE ${APP_ROLE}`);
      await c.query("SELECT set_config('app.user_id', $1, true)", [alice]);
      const visible = await c.query<{ title: string }>("SELECT title FROM projects ORDER BY title");
      await c.query("COMMIT");
      return visible.rows.map((r) => r.title);
    });

    expect(asRole).toEqual(["Alice project"]);
  });

  it("blocks a cross-tenant write under RLS", async () => {
    const alice = await makeUser(`alice2-${Date.now()}@example.com`);
    const bob = await makeUser(`bob2-${Date.now()}@example.com`);
    const bobProject = await queryOne<{ id: string }>(`INSERT INTO projects (owner_id, title) VALUES ($1,'Bob only') RETURNING id`, [bob]);

    await expect(
      admin(async (c) => {
        await c.query("BEGIN");
        await c.query(`SET LOCAL ROLE ${APP_ROLE}`);
        await c.query("SELECT set_config('app.user_id', $1, true)", [alice]);
        // Claiming Bob's project as Alice must be rejected by the WITH CHECK clause.
        await c.query(`UPDATE projects SET title = 'hijacked' WHERE id = $1`, [bobProject!.id]);
        await c.query("COMMIT");
      }),
    ).resolves.toBeUndefined();

    const check = await queryOne<{ title: string }>("SELECT title FROM projects WHERE id = $1", [bobProject!.id]);
    expect(check?.title).toBe("Bob only");
  });

  it("deduplicates jobs by idempotency key", async () => {
    const owner = await makeUser(`jobs-${Date.now()}@example.com`);
    const first = await enqueueJob({ ownerId: owner, kind: "narration", idempotencyKey: "dup-key-1" });
    const second = await enqueueJob({ ownerId: owner, kind: "narration", idempotencyKey: "dup-key-1" });
    expect(second.deduplicated).toBe(true);
    expect(second.job.id).toBe(first.job.id);
  });

  it("never allows a negative credit balance under concurrency", async () => {
    const owner = await makeUser(`credits-${Date.now()}@example.com`);
    const attempts = Array.from({ length: 12 }).map(() =>
      queryOne<{ credit_balance: number }>(
        `UPDATE users SET credit_balance = credit_balance - 1 WHERE id = $1 AND credit_balance >= 1 RETURNING credit_balance`,
        [owner],
      ),
    );
    const results = await Promise.all(attempts);
    const successes = results.filter(Boolean).length;
    const final = await queryOne<{ credit_balance: number }>("SELECT credit_balance FROM users WHERE id = $1", [owner]);
    expect(successes).toBe(10);
    expect(final?.credit_balance).toBe(0);
  });

  it("cascades deletes from project to scenes", async () => {
    const owner = await makeUser(`cascade-${Date.now()}@example.com`);
    const project = await queryOne<{ id: string }>(`INSERT INTO projects (owner_id, title) VALUES ($1,'Cascade') RETURNING id`, [owner]);
    const story = await queryOne<{ id: string }>(
      `INSERT INTO stories (project_id, owner_id, genre) VALUES ($1,$2,'mystery') RETURNING id`,
      [project!.id, owner],
    );
    await query(`INSERT INTO scenes (story_id, project_id, owner_id, position, narration) VALUES ($1,$2,$3,0,'text')`, [
      story!.id,
      project!.id,
      owner,
    ]);
    await query(`DELETE FROM projects WHERE id = $1`, [project!.id]);
    const remaining = await queryOne<{ count: string }>(`SELECT count(*)::text AS count FROM scenes WHERE story_id = $1`, [story!.id]);
    expect(remaining?.count).toBe("0");
  });

  it("rejects duplicate story version numbers", async () => {
    const owner = await makeUser(`versions-${Date.now()}@example.com`);
    const project = await queryOne<{ id: string }>(`INSERT INTO projects (owner_id, title) VALUES ($1,'V') RETURNING id`, [owner]);
    const story = await queryOne<{ id: string }>(
      `INSERT INTO stories (project_id, owner_id, genre) VALUES ($1,$2,'mystery') RETURNING id`,
      [project!.id, owner],
    );
    await query(
      `INSERT INTO story_versions (story_id, owner_id, version, body) VALUES ($1,$2,1,'a')`,
      [story!.id, owner],
    );
    await expect(
      query(`INSERT INTO story_versions (story_id, owner_id, version, body) VALUES ($1,$2,1,'b')`, [story!.id, owner]),
    ).rejects.toThrow(/duplicate key/);
  });

  it("stops the queue from claiming the same job twice", async () => {
    const owner = await makeUser(`queue-${Date.now()}@example.com`);
    const job = await enqueueJob({ ownerId: owner, kind: "image", idempotencyKey: `q-${Date.now()}` });

    const claim = () =>
      queryOne<{ id: string }>(
        `UPDATE generation_jobs SET status='processing', worker_id=$1
          WHERE id = (SELECT id FROM generation_jobs WHERE status='pending' AND kind='image' ORDER BY created_at
                      FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id`,
        ["test-worker"],
      );

    const [a, b] = await Promise.all([claim(), claim()]);
    const claimed = [a?.id, b?.id].filter(Boolean);
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toBe(job.job.id);
  });
});
