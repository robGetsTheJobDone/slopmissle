-- Generated from the relational target IR for SQLite. Do not edit.

pragma foreign_keys = on;

create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);

insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', 'e15c3227a78e982b') on conflict (id) do update set fingerprint = excluded.fingerprint;

create table restaurant_group (
  id text primary key,
  name text not null
);

alter table restaurant_group
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table restaurant_group
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger restaurant_group_set_updated_at after update on restaurant_group
for each row when new.updated_at = old.updated_at
begin
  update restaurant_group set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table restaurant (
  id text primary key,
  name text not null,
  capacity integer not null,
  active integer not null check (active in (0, 1)),
  metadata text check (json_valid(metadata)),
  group_id text not null,
  constraint restaurant_group_fk foreign key (group_id) references restaurant_group (id),
  constraint restaurant_restaurant_capacity_positive_check check (capacity > 0)
);

alter table restaurant
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table restaurant
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index restaurant_group_idx on restaurant (group_id);

create trigger restaurant_set_updated_at after update on restaurant
for each row when new.updated_at = old.updated_at
begin
  update restaurant set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

