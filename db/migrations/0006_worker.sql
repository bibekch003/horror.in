-- 0006_worker.sql — worker heartbeat + job lifecycle helpers.

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  worker_id     text PRIMARY KEY,
  kind          text NOT NULL,
  started_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  current_job   uuid,
  processed     integer NOT NULL DEFAULT 0,
  failed        integer NOT NULL DEFAULT 0,
  version       text
);

CREATE INDEX IF NOT EXISTS generation_jobs_stale_idx
  ON generation_jobs (status, started_at)
  WHERE status = 'processing';
