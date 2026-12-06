-- 0003_rls.sql — Row Level Security.
--
-- Enforcement model (see docs/SECURITY.md):
--   * The application connects with a NON-OWNER role (horrify_app) and sets
--     `app.user_id` per transaction. RLS then filters every row.
--   * The migration/owner role bypasses RLS, which is what the background
--     worker uses (it is a trusted process operating on all tenants).
--   * Application code ALSO checks ownership explicitly (defence in depth),
--     so a misconfigured connection does not silently leak rows.
--
-- Every owner-scoped table gets the same four policies. `app.user_id` is set
-- with SET LOCAL inside a transaction, so it cannot leak between requests.

ALTER TABLE projects         ENABLE ROW LEVEL SECURITY;
ALTER TABLE stories          ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_versions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE characters       ENABLE ROW LEVEL SECURITY;
ALTER TABLE scenes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE audio_assets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE image_assets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE video_exports    ENABLE ROW LEVEL SECURITY;
ALTER TABLE generation_jobs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications    ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_ledger     ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE users            ENABLE ROW LEVEL SECURITY;
ALTER TABLE music_assets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE reference_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_entries ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION current_app_user() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

DO $$
DECLARE
  t text;
  owner_tables text[] := ARRAY[
    'projects','stories','story_versions','characters','scenes',
    'voice_profiles','audio_assets','image_assets','video_exports',
    'generation_jobs','notifications','usage_ledger','subscriptions'
  ];
BEGIN
  FOREACH t IN ARRAY owner_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_select ON %I', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_insert ON %I', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_update ON %I', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_delete ON %I', t, t);

    EXECUTE format(
      'CREATE POLICY %I_owner_select ON %I FOR SELECT USING (owner_id = current_app_user())', t, t);
    EXECUTE format(
      'CREATE POLICY %I_owner_insert ON %I FOR INSERT WITH CHECK (owner_id = current_app_user())', t, t);
    EXECUTE format(
      'CREATE POLICY %I_owner_update ON %I FOR UPDATE USING (owner_id = current_app_user()) WITH CHECK (owner_id = current_app_user())', t, t);
    EXECUTE format(
      'CREATE POLICY %I_owner_delete ON %I FOR DELETE USING (owner_id = current_app_user())', t, t);
  END LOOP;
END;
$$;

-- users / profiles / sessions: a row is visible only to its own user.
DROP POLICY IF EXISTS users_self_select ON users;
CREATE POLICY users_self_select ON users FOR SELECT USING (id = current_app_user());
DROP POLICY IF EXISTS users_self_update ON users;
CREATE POLICY users_self_update ON users FOR UPDATE USING (id = current_app_user()) WITH CHECK (id = current_app_user());

DROP POLICY IF EXISTS profiles_self_all ON profiles;
CREATE POLICY profiles_self_all ON profiles FOR ALL USING (user_id = current_app_user()) WITH CHECK (user_id = current_app_user());

DROP POLICY IF EXISTS sessions_self_all ON sessions;
CREATE POLICY sessions_self_all ON sessions FOR ALL USING (user_id = current_app_user()) WITH CHECK (user_id = current_app_user());

-- Shared catalogue tables: rows with owner_id IS NULL are the public library.
DROP POLICY IF EXISTS music_assets_read ON music_assets;
CREATE POLICY music_assets_read ON music_assets FOR SELECT USING (owner_id IS NULL OR owner_id = current_app_user());
DROP POLICY IF EXISTS music_assets_write ON music_assets;
CREATE POLICY music_assets_write ON music_assets FOR INSERT WITH CHECK (owner_id = current_app_user());
DROP POLICY IF EXISTS music_assets_modify ON music_assets;
CREATE POLICY music_assets_modify ON music_assets FOR UPDATE USING (owner_id = current_app_user()) WITH CHECK (owner_id = current_app_user());
DROP POLICY IF EXISTS music_assets_delete ON music_assets;
CREATE POLICY music_assets_delete ON music_assets FOR DELETE USING (owner_id = current_app_user());

DROP POLICY IF EXISTS reference_sources_read ON reference_sources;
CREATE POLICY reference_sources_read ON reference_sources FOR SELECT USING (owner_id IS NULL OR owner_id = current_app_user());
DROP POLICY IF EXISTS reference_sources_write ON reference_sources;
CREATE POLICY reference_sources_write ON reference_sources FOR INSERT WITH CHECK (owner_id = current_app_user());
DROP POLICY IF EXISTS reference_sources_modify ON reference_sources;
CREATE POLICY reference_sources_modify ON reference_sources FOR UPDATE USING (owner_id = current_app_user()) WITH CHECK (owner_id = current_app_user());

DROP POLICY IF EXISTS knowledge_entries_read ON knowledge_entries;
CREATE POLICY knowledge_entries_read ON knowledge_entries FOR SELECT USING (owner_id IS NULL OR owner_id = current_app_user());
DROP POLICY IF EXISTS knowledge_entries_write ON knowledge_entries;
CREATE POLICY knowledge_entries_write ON knowledge_entries FOR INSERT WITH CHECK (owner_id = current_app_user());

-- Grants for the restricted application role, when it exists.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'horrify_app') THEN
    GRANT USAGE ON SCHEMA public TO horrify_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO horrify_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO horrify_app;
    GRANT EXECUTE ON FUNCTION current_app_user() TO horrify_app;
  END IF;
END;
$$;
