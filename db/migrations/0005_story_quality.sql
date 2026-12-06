-- 0005_story_quality.sql — persisted evaluation + continuity reports.

ALTER TABLE stories ADD COLUMN IF NOT EXISTS evaluation jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS continuity jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS engine_note text;

ALTER TABLE projects ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS stories_status_idx ON stories (status);
CREATE INDEX IF NOT EXISTS video_exports_status_idx ON video_exports (status);
CREATE INDEX IF NOT EXISTS generation_jobs_kind_status_idx ON generation_jobs (kind, status);
