-- 0001_core.sql — identities, projects, stories, scenes.
-- Portable PostgreSQL: no proprietary extensions, no vendor-only features.

CREATE TABLE IF NOT EXISTS schema_migrations (
  id          text PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------- users
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           text NOT NULL,
  password_hash   text,
  role            text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'pending')),
  email_verified  boolean NOT NULL DEFAULT false,
  credit_balance  integer NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
  plan            text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'creator', 'professional', 'studio')),
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));
CREATE INDEX users_status_idx ON users (status);
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE profiles (
  user_id         uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name    text NOT NULL DEFAULT '',
  avatar_url      text,
  timezone        text NOT NULL DEFAULT 'Asia/Kolkata',
  locale          text NOT NULL DEFAULT 'en-IN',
  bio             text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,
  csrf_token    text NOT NULL,
  user_agent    text,
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

-- ---------------------------------------------------------------- projects
CREATE TABLE projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       text NOT NULL,
  description text,
  genre       text NOT NULL DEFAULT 'psychological_horror',
  format      text NOT NULL DEFAULT 'long' CHECK (format IN ('long', 'short')),
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_production', 'completed', 'archived')),
  cover_key   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX projects_owner_updated_idx ON projects (owner_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE TRIGGER projects_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE stories (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          text NOT NULL DEFAULT '',
  logline        text,
  genre          text NOT NULL,
  config         jsonb NOT NULL DEFAULT '{}'::jsonb,
  outline        jsonb NOT NULL DEFAULT '[]'::jsonb,
  body           text NOT NULL DEFAULT '',
  word_count     integer NOT NULL DEFAULT 0,
  engine         text,
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'generating', 'ready', 'failed')),
  version        integer NOT NULL DEFAULT 1,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stories_project_idx ON stories (project_id);
CREATE INDEX stories_owner_idx ON stories (owner_id);
CREATE TRIGGER stories_updated_at BEFORE UPDATE ON stories FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE story_versions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id       uuid NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  owner_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version        integer NOT NULL,
  body           text NOT NULL,
  outline        jsonb NOT NULL DEFAULT '[]'::jsonb,
  change_summary text,
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (story_id, version)
);

CREATE TABLE characters (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  role         text NOT NULL DEFAULT 'supporting',
  description  text NOT NULL DEFAULT '',
  traits       jsonb NOT NULL DEFAULT '[]'::jsonb,
  reference_key text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX characters_project_idx ON characters (project_id);
CREATE TRIGGER characters_updated_at BEFORE UPDATE ON characters FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE scenes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id        uuid NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  project_id      uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position        integer NOT NULL,
  title           text NOT NULL DEFAULT '',
  narration       text NOT NULL DEFAULT '',
  visual_prompt   text NOT NULL DEFAULT '',
  duration_seconds numeric(8,2) NOT NULL DEFAULT 20 CHECK (duration_seconds >= 0),
  image_key       text,
  audio_key       text,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'narrated', 'visualised', 'ready', 'failed')),
  meta            jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (story_id, position)
);
CREATE INDEX scenes_story_position_idx ON scenes (story_id, position);
CREATE TRIGGER scenes_updated_at BEFORE UPDATE ON scenes FOR EACH ROW EXECUTE FUNCTION set_updated_at();
