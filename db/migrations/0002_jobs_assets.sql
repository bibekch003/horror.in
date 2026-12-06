-- 0002_jobs_assets.sql — generation queue, media assets, licensing, billing ledger.

CREATE TABLE voice_profiles (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL,
  provider      text NOT NULL,
  provider_voice text NOT NULL,
  language      text NOT NULL DEFAULT 'en',
  accent        text NOT NULL DEFAULT 'neutral',
  gender        text NOT NULL DEFAULT 'neutral' CHECK (gender IN ('male', 'female', 'neutral')),
  speed         numeric(4,2) NOT NULL DEFAULT 1.00 CHECK (speed BETWEEN 0.5 AND 2.0),
  pitch         numeric(5,2) NOT NULL DEFAULT 1.00 CHECK (pitch BETWEEN 0.5 AND 2.0),
  style         text NOT NULL DEFAULT 'calm',
  is_default    boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voice_profiles_owner_idx ON voice_profiles (owner_id);
CREATE UNIQUE INDEX voice_profiles_one_default ON voice_profiles (owner_id) WHERE is_default;
CREATE TRIGGER voice_profiles_updated_at BEFORE UPDATE ON voice_profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE audio_assets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id   uuid REFERENCES projects(id) ON DELETE CASCADE,
  scene_id     uuid REFERENCES scenes(id) ON DELETE SET NULL,
  kind         text NOT NULL CHECK (kind IN ('narration', 'music', 'sfx', 'mix', 'preview')),
  provider     text NOT NULL,
  storage_key  text NOT NULL,
  mime         text NOT NULL DEFAULT 'audio/mpeg',
  duration_seconds numeric(10,2),
  size_bytes   bigint,
  quality      text NOT NULL DEFAULT 'production' CHECK (quality IN ('production', 'preview')),
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audio_assets_owner_idx ON audio_assets (owner_id, created_at DESC);
CREATE INDEX audio_assets_scene_idx ON audio_assets (scene_id);

CREATE TABLE image_assets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id   uuid REFERENCES projects(id) ON DELETE CASCADE,
  scene_id     uuid REFERENCES scenes(id) ON DELETE SET NULL,
  provider     text NOT NULL,
  storage_key  text NOT NULL,
  mime         text NOT NULL DEFAULT 'image/png',
  width        integer,
  height       integer,
  aspect       text NOT NULL DEFAULT '16:9' CHECK (aspect IN ('16:9', '9:16', '1:1')),
  prompt       text,
  quality      text NOT NULL DEFAULT 'production' CHECK (quality IN ('production', 'placeholder')),
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX image_assets_owner_idx ON image_assets (owner_id, created_at DESC);
CREATE INDEX image_assets_scene_idx ON image_assets (scene_id);

CREATE TABLE video_exports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile       text NOT NULL DEFAULT 'long' CHECK (profile IN ('long', 'short')),
  storage_key   text,
  mime          text NOT NULL DEFAULT 'video/mp4',
  status        text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'rendering', 'ready', 'failed', 'cancelled')),
  duration_seconds numeric(10,2),
  size_bytes    bigint,
  manifest      jsonb NOT NULL DEFAULT '{}'::jsonb,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX video_exports_project_idx ON video_exports (project_id, created_at DESC);
CREATE TRIGGER video_exports_updated_at BEFORE UPDATE ON video_exports FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE generation_jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id      uuid REFERENCES projects(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('story','story_eval','narration','image','music_match','render','subtitles','shorts','thumbnail','reference_discovery')),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','completed','failed','cancelled')),
  progress        smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  payload         jsonb NOT NULL DEFAULT '{}'::jsonb,
  result          jsonb,
  error           text,
  attempts        integer NOT NULL DEFAULT 0,
  max_attempts    integer NOT NULL DEFAULT 3,
  idempotency_key text,
  priority        smallint NOT NULL DEFAULT 5,
  worker_id       text,
  scheduled_at    timestamptz NOT NULL DEFAULT now(),
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX generation_jobs_claim_idx ON generation_jobs (status, scheduled_at) WHERE status IN ('pending','processing');
CREATE INDEX generation_jobs_owner_idx ON generation_jobs (owner_id, created_at DESC);
CREATE INDEX generation_jobs_project_idx ON generation_jobs (project_id, kind);
CREATE UNIQUE INDEX generation_jobs_idempotency ON generation_jobs (owner_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE TRIGGER generation_jobs_updated_at BEFORE UPDATE ON generation_jobs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE music_assets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid REFERENCES users(id) ON DELETE CASCADE,
  title          text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('music', 'sfx')),
  category       text NOT NULL,
  mood           text[] NOT NULL DEFAULT '{}',
  storage_key    text,
  source_url     text,
  duration_seconds numeric(10,2),
  licence_type   text NOT NULL DEFAULT 'unknown',
  licence_url    text,
  attribution    text,
  commercial_use boolean NOT NULL DEFAULT false,
  verified       boolean NOT NULL DEFAULT false,
  verified_at    timestamptz,
  verified_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX music_assets_kind_category_idx ON music_assets (kind, category);
CREATE INDEX music_assets_owner_idx ON music_assets (owner_id);
CREATE INDEX music_assets_mood_idx ON music_assets USING gin (mood);

CREATE TABLE asset_licences (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_kind    text NOT NULL,
  asset_id      uuid NOT NULL,
  licence_type  text NOT NULL,
  licence_url   text,
  attribution   text,
  commercial_use boolean NOT NULL DEFAULT false,
  verified_at   timestamptz,
  verified_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX asset_licences_asset_idx ON asset_licences (asset_kind, asset_id);

CREATE TABLE reference_sources (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid REFERENCES users(id) ON DELETE CASCADE,
  title         text NOT NULL,
  source_type   text NOT NULL CHECK (source_type IN ('upload','public_domain','licensed','url','internal')),
  url           text,
  licence       text NOT NULL DEFAULT 'unknown',
  attribution   text,
  status        text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','approved','rejected')),
  content_hash  text,
  content       text,
  reviewed_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reference_sources_status_idx ON reference_sources (status);
CREATE UNIQUE INDEX reference_sources_hash_key ON reference_sources (content_hash) WHERE content_hash IS NOT NULL;

CREATE TABLE knowledge_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id   uuid REFERENCES reference_sources(id) ON DELETE CASCADE,
  owner_id    uuid REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('genre_knowledge','narrative_pattern','structure_analysis','craft_note')),
  title       text NOT NULL,
  content     text NOT NULL,
  tags        text[] NOT NULL DEFAULT '{}',
  approved    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_entries_tags_idx ON knowledge_entries USING gin (tags);

CREATE TABLE subscriptions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan                text NOT NULL CHECK (plan IN ('free','creator','professional','studio')),
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active','past_due','cancelled','trialing')),
  credits_per_period  integer NOT NULL DEFAULT 0,
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end  timestamptz,
  provider            text,
  external_id         text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_owner_idx ON subscriptions (owner_id);
CREATE TRIGGER subscriptions_updated_at BEFORE UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE usage_ledger (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta         integer NOT NULL,
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  reason        text NOT NULL,
  job_id        uuid REFERENCES generation_jobs(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_ledger_owner_idx ON usage_ledger (owner_id, created_at DESC);

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL DEFAULT 'info' CHECK (kind IN ('info','success','warning','error')),
  title      text NOT NULL,
  body       text,
  link       text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_owner_idx ON notifications (owner_id, created_at DESC);

CREATE TABLE audit_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_role  text,
  action      text NOT NULL,
  target_type text,
  target_id   text,
  ip          text,
  user_agent  text,
  meta        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id, created_at DESC);

CREATE TABLE rate_limits (
  bucket       text NOT NULL,
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

CREATE TABLE feature_flags (
  key         text PRIMARY KEY,
  enabled     boolean NOT NULL DEFAULT false,
  description text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
