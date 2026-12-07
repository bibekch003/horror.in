-- 0007_guest_mode.sql — anonymous workspaces.
--
-- Guests are real rows in `users` (role 'user', status 'active', is_guest true)
-- so every existing ownership check, RLS policy and foreign key keeps working
-- unchanged. A guest is private to the browser that created it.

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS users_is_guest_idx ON users (is_guest, created_at)
  WHERE is_guest;

COMMENT ON COLUMN users.is_guest IS
  'Anonymous workspace created on first visit. Safe to prune when it has no projects.';
