-- Slopmissle SQLite transactional outbox.
create table if not exists slopmissle_outbox_events (
  id text primary key,
  event_name text not null,
  payload text not null check (json_valid(payload)),
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null,
  next_attempt_at text not null,
  occurred_at text not null,
  lease_owner text,
  lease_until text,
  last_error text,
  completed_at text,
  created_at text not null default current_timestamp,
  updated_at text not null default current_timestamp
);
create index if not exists slopmissle_outbox_pending_idx
  on slopmissle_outbox_events (next_attempt_at, id) where status = 'pending';

create table if not exists slopmissle_outbox_attempts (
  event_id text not null references slopmissle_outbox_events(id) on delete cascade,
  attempt integer not null,
  worker_id text not null,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  started_at text not null,
  completed_at text,
  error text,
  primary key (event_id, attempt)
);
