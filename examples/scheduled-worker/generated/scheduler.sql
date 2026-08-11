-- Slopmissle durable scheduler storage. Apply once per database.
create table if not exists slopmissle_scheduler_schedules (
  id text primary key,
  definition jsonb not null,
  next_run_at timestamptz not null,
  lease_owner text,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists slopmissle_scheduler_due_idx
  on slopmissle_scheduler_schedules (next_run_at);

create table if not exists slopmissle_scheduler_occurrences (
  schedule_id text not null references slopmissle_scheduler_schedules(id) on delete cascade,
  due_at timestamptz not null,
  occurrence_id text not null unique,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  lease_owner text not null,
  attempts integer not null default 1,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  error text,
  primary key (schedule_id, due_at)
);
create index if not exists slopmissle_scheduler_occurrences_status_idx
  on slopmissle_scheduler_occurrences (status, started_at);
