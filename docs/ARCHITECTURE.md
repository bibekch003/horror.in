# Architecture

## Shape

```
Browser ──► Next.js (app + API routes) ──► PostgreSQL
                    │                         ▲
                    │ enqueue job             │ claim (SKIP LOCKED)
                    ▼                         │
             generation_jobs ────────────────┘
                    │
        ┌───────────┴────────────┐
        ▼                        ▼
  Node worker               Python media worker
  (story, shorts,           (narration, images,
   thumbnails)               render, subtitles)
                    │
                    ▼
              Object storage (local | S3 | Supabase)
```

The web app never renders video or synthesises audio inside a request. Anything slow becomes a row in
`generation_jobs`; workers claim rows with `FOR UPDATE SKIP LOCKED`, so any number of workers can run
without double-processing.

## Decisions worth knowing

**Portable SQL instead of an ORM.** Migrations are plain `.sql` files applied in filename order and
recorded in `schema_migrations`. No proprietary syntax, no generated client, and the same files run
against local Postgres, Docker, Supabase, Neon or RDS. Two runners implement the same algorithm:
`src/lib/db/migrate.ts` (used by tests) and `scripts/migrate.mjs` (used by Docker/CI, no build step).

**Two workers, one queue.** Text jobs need the TypeScript provider adapters; media jobs need FFmpeg and
Python libraries. Both claim from the same table by `kind`, so the split is a deployment detail, not an
architectural fork. Both are bounded by a concurrency setting.

**Provider interfaces everywhere.** `src/lib/providers/*` (LLM) and `worker/{tts,image,storage}.py`
define the contracts. Adding a provider means adding one class and one env value — no call sites change.

**Provenance is data, not marketing.** `stories.engine`, `audio_assets.provider/quality`,
`image_assets.provider/quality`, `video_exports.manifest` and `generation_jobs.result` record what
actually ran. The UI reads those fields rather than assuming.

**Row Level Security plus application checks.** Every owner-scoped table has RLS policies keyed on
`current_setting('app.user_id')`, set per transaction with `SET LOCAL`. Application queries also filter
by `owner_id`. Either layer alone would be enough; both are present because a misconfigured connection
should not become a data breach.

**Storage keys carry ownership.** Keys are `u/<owner-uuid>/<kind>/<timestamp>-<name>`, and the only
public route (`/api/assets/[...key]`) re-checks the owner on every request. A leaked URL is useless to
another account.

## Story engine

`src/lib/story/engine.ts` is a deterministic generator (seeded, reproducible) that composes original
prose from purpose-written atmosphere pools over a beat ladder: cold open → ordinary world →
disturbance → narrowing → escalation → isolation → reversal → revelation → climax → aftermath.

It is not a language model and the UI says so. Its value is that the whole pipeline — scenes,
narration timing, images, subtitles, render — can be exercised without an API key.

When an LLM is configured, `generateStory()` prefers it, validates the JSON response against a schema,
and falls back to the local engine on failure. A fallback always returns `fallbackReason`, which is
stored on the story (`engine_note`) and shown in the editor.

## Job lifecycle

`pending → processing → completed | failed`, with `cancelled` available while pending/processing.

- Attempts are counted; failure re-queues with backoff until `max_attempts`, then marks `failed` and
  writes a notification.
- Handlers are idempotent: narration skips scenes that already have audio, images skip scenes that
  already have art. Re-running a job never re-bills completed work.
- Enqueue takes an idempotency key (kind + project + 2-minute bucket), so double-clicks return the same
  job instead of starting a second one.
- Retry is an explicit user action and only allowed on failed/cancelled jobs.

## What is deliberately not here

- No websockets: the project page polls only while a job is active, then stops.
- No message broker: PostgreSQL is the queue. It is the right trade at this scale and removes a
  deployment dependency; move to Redis/SQS if throughput demands it.
- No microservices: one Next.js app, one worker image, one database.
