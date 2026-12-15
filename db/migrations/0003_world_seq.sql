-- The world service's command count at the moment it saved this row. After a
-- crash it replays only the logged commands past this number.
alter table world_docs add column seq bigint not null default 0;
