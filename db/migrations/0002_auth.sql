-- Sign-in tables for Better Auth (lib/server/betterAuth.ts), with the
-- anonymous plugin's isAnonymous column. Column names are Better Auth's own
-- (camelCase, quoted). auth_user.id is the game's accounts.id. Ids are uuids
-- the database generates (Better Auth's generateId: "uuid").

create table auth_user (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  email           text not null unique,
  "emailVerified" boolean not null default false,
  image           text,
  "createdAt"     timestamptz not null default now(),
  "updatedAt"     timestamptz not null default now(),
  "isAnonymous"   boolean default false
);

create table auth_session (
  id              uuid primary key default gen_random_uuid(),
  "expiresAt"     timestamptz not null,
  token           text not null unique,
  "createdAt"     timestamptz not null default now(),
  "updatedAt"     timestamptz not null default now(),
  "ipAddress"     text,
  "userAgent"     text,
  "userId"        uuid not null references auth_user (id) on delete cascade
);
create index auth_session_user on auth_session ("userId");

create table auth_account (
  id                      uuid primary key default gen_random_uuid(),
  "accountId"             text not null,
  "providerId"            text not null,
  "userId"                uuid not null references auth_user (id) on delete cascade,
  "accessToken"           text,
  "refreshToken"          text,
  "idToken"               text,
  "accessTokenExpiresAt"  timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope                   text,
  password                text,
  "createdAt"             timestamptz not null default now(),
  "updatedAt"             timestamptz not null default now()
);
create index auth_account_user on auth_account ("userId");

create table auth_verification (
  id            uuid primary key default gen_random_uuid(),
  identifier    text not null,
  value         text not null,
  "expiresAt"   timestamptz not null,
  "createdAt"   timestamptz not null default now(),
  "updatedAt"   timestamptz not null default now()
);
create index auth_verification_identifier on auth_verification (identifier);
