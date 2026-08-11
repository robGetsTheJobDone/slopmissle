-- Generated from the relational target IR. Do not edit.

create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);

insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', 'e15c3227a78e982b') on conflict (id) do update set fingerprint = excluded.fingerprint;

create or replace function slopmissle_app_set_updated_at() returns trigger as $$
begin
  new.updated_at = current_timestamp;
  return new;
end;
$$ language plpgsql;

create table restaurant_group (
  id uuid primary key,
  name text not null
);

alter table restaurant_group
add column created_at timestamptz not null default current_timestamp;

alter table restaurant_group
add column updated_at timestamptz not null default current_timestamp;

create trigger restaurant_group_set_updated_at before update on restaurant_group
for each row execute function slopmissle_app_set_updated_at();

create table restaurant (
  id uuid primary key,
  name text not null,
  capacity integer not null,
  active boolean not null,
  metadata jsonb,
  group_id uuid not null,
  constraint restaurant_group_fk foreign key (group_id) references restaurant_group (id),
  constraint restaurant_restaurant_capacity_positive_check check (capacity > 0)
);

alter table restaurant
add column created_at timestamptz not null default current_timestamp;

alter table restaurant
add column updated_at timestamptz not null default current_timestamp;

create index restaurant_group_idx on restaurant (group_id);

create trigger restaurant_set_updated_at before update on restaurant
for each row execute function slopmissle_app_set_updated_at();

