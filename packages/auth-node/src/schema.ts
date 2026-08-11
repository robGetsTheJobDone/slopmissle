export const postgresAuthenticationSchema = `-- Slopmissle authentication storage. Apply once per database.
create table if not exists slopmissle_auth_users (
  id text primary key,
  roles jsonb not null default '[]'::jsonb,
  claims jsonb not null default '{}'::jsonb,
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists slopmissle_auth_password_identities (
  provider_id text not null,
  identifier text not null,
  user_id text not null references slopmissle_auth_users(id) on delete cascade,
  password_hash text not null,
  identifier_verified boolean not null default false,
  primary key (provider_id, identifier),
  unique (provider_id, user_id)
);

create table if not exists slopmissle_auth_external_identities (
  issuer text not null,
  subject text not null,
  provider_id text not null,
  user_id text not null references slopmissle_auth_users(id) on delete cascade,
  claims jsonb not null default '{}'::jsonb,
  primary key (issuer, subject),
  unique (provider_id, user_id)
);

create table if not exists slopmissle_auth_sessions (
  id text primary key,
  token_hash char(64) not null unique,
  user_id text not null references slopmissle_auth_users(id) on delete cascade,
  principal jsonb not null,
  issued_at timestamptz not null,
  idle_expires_at timestamptz not null,
  absolute_expires_at timestamptz not null
);
create index if not exists slopmissle_auth_sessions_user_id_idx on slopmissle_auth_sessions(user_id);
create index if not exists slopmissle_auth_sessions_expiry_idx on slopmissle_auth_sessions(absolute_expires_at);

create table if not exists slopmissle_auth_tokens (
  token_hash char(64) primary key,
  purpose text not null check (purpose in ('verify-identifier', 'reset-password')),
  provider_id text not null,
  user_id text not null references slopmissle_auth_users(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index if not exists slopmissle_auth_tokens_expiry_idx on slopmissle_auth_tokens(expires_at);
`;

export const postgresAuthenticationCleanupSql = `
delete from slopmissle_auth_sessions
where idle_expires_at <= now() or absolute_expires_at <= now();
delete from slopmissle_auth_tokens
where expires_at <= now() or consumed_at is not null;
`;
