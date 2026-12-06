-- The in-house forum is gone (2026-12-05); the community lives on Discord.
-- This removes everything the forum kept in the database. Nothing in the code
-- reads any of it (spec/auth.md, "The forum is gone").
--
-- DESTRUCTIVE, and checked first: the three tables were empty, no account held
-- a forum name, and no account was a forum admin.

drop table if exists forum_posts;
drop table if exists forum_threads;
drop table if exists forum_bans;

-- The forum name and the forum's moderator flag. (The game's admin console is
-- gated by ADMIN_PASSWORD and never used this column.)
alter table accounts
  drop column if exists handle,
  drop column if exists handle_lower,
  drop column if exists is_admin;

-- The forum's side store: reactions, edit stamps, tags and read markers, kept
-- as prefixed rows beside the world. `main` and `battle:*` rows are untouched.
delete from world_docs where id like 'forum:%';
