-- Extra detail shown on /admin/admins: who added an admin, their F3 name and
-- their last sign-in. All nullable, so existing rows and older app versions
-- are unaffected, and the app works with or without these columns.
--
-- Production: run as app_codex (see the codex-prod-database skill), and declare
-- the same columns in the F3-Nation/f3-nation Drizzle schema.
-- To rehearse, change COMMIT to ROLLBACK.
BEGIN;

ALTER TABLE codex.admins
  ADD COLUMN IF NOT EXISTS added_by varchar(255),
  ADD COLUMN IF NOT EXISTS f3_name text,
  ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;

COMMIT;
