-- Generated from the relational target IR for SQLite. Do not edit.

pragma foreign_keys = on;

create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);

insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', 'fcfd677571cd1059') on conflict (id) do update set fingerprint = excluded.fingerprint;

create table outbox_record (
  id text primary key,
  value text not null
);

alter table outbox_record
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table outbox_record
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger outbox_record_set_updated_at after update on outbox_record
for each row when new.updated_at = old.updated_at
begin
  update outbox_record set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

