-- Battles are filed once (lib/server/store.ts pushBattle). Lists read them
-- LIGHT: this view leaves the heavy limbs behind in the database — the prose
-- log, the step record and the two muster rolls — and `after`, which is for
-- the two commanders only. lib/server/logs.ts LIGHT_DROPS names the same four;
-- keep them in step.
--
-- A plain view: Postgres folds it into the query, so the world_logs indexes
-- (kind + n, the GIN on keys) serve it as they serve the table.

create view world_logs_light
with (security_invoker = true) as
select world_id, id, kind, keys, tick, n, at,
       doc - 'log' - 'forces' - 'after' - 'steps' as doc
from world_logs;

-- Server-only, like the table it reads: no client grant.
revoke all on world_logs_light from anon, authenticated;
