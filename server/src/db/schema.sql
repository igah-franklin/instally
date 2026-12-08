-- Pingwell schema. Idempotent: safe to run on every boot.
create extension if not exists pgcrypto;

create table if not exists workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  email text not null unique,
  name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- A connected inbox: a Telegram bot, a Facebook Page, or an Instagram account.
create table if not exists channels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type text not null check (type in ('telegram','messenger','instagram','sandbox')),
  name text not null,
  external_id text not null,          -- bot id / page id / instagram account id
  credentials jsonb not null default '{}',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  unique (type, external_id)
);

create table if not exists contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  external_id text not null,          -- PSID / IGSID / Telegram chat id
  name text,
  username text,
  avatar_url text,
  tags text[] not null default '{}',
  fields jsonb not null default '{}',
  subscribed boolean not null default true,
  human_takeover boolean not null default false,
  unread int not null default 0,
  last_inbound_at timestamptz,
  last_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz not null default now(),
  unique (channel_id, external_id)
);
create index if not exists contacts_ws_last_idx on contacts (workspace_id, last_message_at desc nulls last);
create index if not exists contacts_tags_idx on contacts using gin (tags);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  sender text not null check (sender in ('contact','bot','agent')),
  text text,
  payload jsonb not null default '{}',
  status text not null default 'sent',
  error text,
  created_at timestamptz not null default now()
);
create index if not exists messages_contact_idx on messages (contact_id, created_at);
create index if not exists messages_ws_created_idx on messages (workspace_id, created_at);

create table if not exists flows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  graph jsonb not null default '{"nodes":[],"edges":[]}',
  active boolean not null default false,
  runs int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What starts a flow.
create table if not exists triggers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  flow_id uuid not null references flows(id) on delete cascade,
  channel_id uuid references channels(id) on delete cascade, -- null = any channel
  type text not null check (type in ('keyword','comment','welcome','default')),
  config jsonb not null default '{}',
  active boolean not null default true,
  fired int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists triggers_ws_idx on triggers (workspace_id, type) where active;

-- One contact's position inside a flow.
create table if not exists flow_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  flow_id uuid not null references flows(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  node_id text,
  status text not null check (status in ('running','waiting_button','waiting_input','delayed','done','cancelled')),
  context jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Button taps: one branch per tap.
-- NARRATION: "Two new columns on flow_runs, added idempotently because this file runs on every boot.
--   buttons_shown counts how many times this run has displayed a set of buttons, so every display gets its own
--   number, even when a looping flow shows the same message again. taps_claimed records every tap the run has
--   already acted on. Taps are claimed per run, so the claim lives on the run row and no new table is needed.
--   Placement matters: this whole file runs as one transaction, and the CREATE INDEX below takes a SHARE lock
--   on flow_runs. If this ALTER came after it, two processes booting together would each hold SHARE and wait
--   for the other's exclusive lock, which is a deadlock. Putting it first means the second process simply waits."
alter table flow_runs
  add column if not exists buttons_shown int not null default 0,
  add column if not exists taps_claimed text[] not null default '{}';
create index if not exists flow_runs_waiting_idx on flow_runs (contact_id) where status in ('waiting_button','waiting_input','delayed');

create table if not exists broadcasts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  name text not null,
  text text,
  flow_id uuid references flows(id) on delete set null, -- optionally start a flow instead of plain text
  tags text[] not null default '{}',
  match_all_tags boolean not null default false,
  only_recent boolean not null default true,            -- Meta 24h messaging window
  message_tag text,                                      -- Meta message tag for outside the window
  status text not null default 'draft' check (status in ('draft','scheduled','sending','sent','failed')),
  scheduled_at timestamptz,
  total int not null default 0,
  sent int not null default 0,
  failed int not null default 0,
  created_at timestamptz not null default now()
);

-- Pending Meta OAuth page list, shown to the user to pick which Page/IG to connect.
create table if not exists meta_oauth_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  pages jsonb not null,
  created_at timestamptz not null default now()
);

-- ── Accounts ──────────────────────────────────────────
-- Rows that existed before verification shipped are grandfathered in as verified;
-- every new account starts unverified.
alter table users add column if not exists email_verified boolean not null default true;
alter table users alter column email_verified set default false;
-- Accounts created with Google have no password until the user sets one.
alter table users alter column password_hash drop not null;
alter table users add column if not exists google_id text unique;

-- One-time 6-digit codes sent by email, stored hashed. One live code per user and purpose.
create table if not exists auth_codes (
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('verify','reset')),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, purpose)
);
