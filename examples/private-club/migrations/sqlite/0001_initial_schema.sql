-- Generated from a relational IR migration plan for SQLite. Review before applying.

pragma foreign_keys = on;

create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);

create table household (
  id text primary key,
  name text not null,
  primary_email text not null
);

alter table household
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table household
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger household_set_updated_at after update on household
for each row when new.updated_at = old.updated_at
begin
  update household set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table membership_plan (
  id text primary key,
  name text not null,
  monthly_fee_cents integer not null,
  guest_allowance integer not null,
  active integer not null check (active in (0, 1))
);

alter table membership_plan
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table membership_plan
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger membership_plan_set_updated_at after update on membership_plan
for each row when new.updated_at = old.updated_at
begin
  update membership_plan set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table membership_account (
  id text primary key,
  household_id text not null,
  household_name text not null,
  member_name text not null,
  email text not null,
  plan_name text not null,
  monthly_fee_cents integer not null,
  balance_cents integer not null,
  status text not null,
  auto_pay integer not null check (auto_pay in (0, 1)),
  active integer not null check (active in (0, 1)),
  household_link_id text,
  constraint membership_account_household_link_fk foreign key (household_link_id) references household (id),
  constraint membership_account_membership_fee_positive_check check (monthly_fee_cents > 0),
  constraint membership_account_membership_balance_nonnegative_check check (balance_cents >= 0)
);

alter table membership_account
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table membership_account
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index membership_account_household_link_idx on membership_account (household_link_id);

create trigger membership_account_set_updated_at after update on membership_account
for each row when new.updated_at = old.updated_at
begin
  update membership_account set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table family_member (
  id text primary key,
  household_id text not null,
  full_name text not null,
  relationship text not null,
  email text not null,
  active integer not null check (active in (0, 1)),
  household_link_id text,
  constraint family_member_household_link_fk foreign key (household_link_id) references household (id)
);

alter table family_member
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table family_member
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index family_member_household_link_idx on family_member (household_link_id);

create trigger family_member_set_updated_at after update on family_member
for each row when new.updated_at = old.updated_at
begin
  update family_member set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table payment (
  id text primary key,
  account_id text not null,
  amount_cents integer not null,
  status text not null,
  provider_reference text,
  ledger_account_id text,
  constraint payment_ledger_account_fk foreign key (ledger_account_id) references membership_account (id),
  constraint payment_payment_amount_positive_check check (amount_cents > 0)
);

alter table payment
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table payment
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index payment_ledger_account_idx on payment (ledger_account_id);

create trigger payment_set_updated_at after update on payment
for each row when new.updated_at = old.updated_at
begin
  update payment set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table billing_statement (
  id text primary key,
  account_id text not null,
  member_name text not null,
  member_email text not null,
  description text not null,
  billing_period text not null,
  issued_at text not null check (issued_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(issued_at) = issued_at),
  due_at text not null check (due_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(due_at) = due_at),
  amount_cents integer not null,
  status text not null,
  paid_at text check (paid_at is null or paid_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (paid_at glob '*Z' or paid_at glob '*+[0-9][0-9]:[0-9][0-9]' or paid_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(paid_at) is not null),
  billed_account_id text,
  constraint billing_statement_billed_account_fk foreign key (billed_account_id) references membership_account (id),
  constraint billing_statement_billing_statement_amount_positive_check check (amount_cents > 0)
);

alter table billing_statement
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table billing_statement
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index billing_statement_billed_account_idx on billing_statement (billed_account_id);

create trigger billing_statement_set_updated_at after update on billing_statement
for each row when new.updated_at = old.updated_at
begin
  update billing_statement set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table venue (
  id text primary key,
  name text not null,
  capacity integer not null
);

alter table venue
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table venue
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger venue_set_updated_at after update on venue
for each row when new.updated_at = old.updated_at
begin
  update venue set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table club_event (
  id text primary key,
  event_name text not null,
  event_category text not null,
  description text not null,
  venue_name text not null,
  starts_at text not null check (starts_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (starts_at glob '*Z' or starts_at glob '*+[0-9][0-9]:[0-9][0-9]' or starts_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(starts_at) is not null),
  ends_at text not null check (ends_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (ends_at glob '*Z' or ends_at glob '*+[0-9][0-9]:[0-9][0-9]' or ends_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(ends_at) is not null),
  capacity integer not null,
  booked integer not null,
  ticket_price_cents integer not null,
  sales_open integer not null check (sales_open in (0, 1)),
  published integer not null check (published in (0, 1)),
  venue_id text,
  constraint club_event_venue_fk foreign key (venue_id) references venue (id),
  constraint club_event_event_capacity_positive_check check (capacity > 0),
  constraint club_event_event_ticket_price_nonnegative_check check (ticket_price_cents >= 0)
);

alter table club_event
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table club_event
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index club_event_venue_idx on club_event (venue_id);

create trigger club_event_set_updated_at after update on club_event
for each row when new.updated_at = old.updated_at
begin
  update club_event set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table event_reservation (
  id text primary key,
  event_id text not null,
  event_name text not null,
  member_email text not null,
  seats integer not null,
  total_cents integer not null,
  purchased_at text not null check (purchased_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (purchased_at glob '*Z' or purchased_at glob '*+[0-9][0-9]:[0-9][0-9]' or purchased_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(purchased_at) is not null),
  status text not null,
  club_program_id text,
  constraint event_reservation_club_program_fk foreign key (club_program_id) references club_event (id),
  constraint event_reservation_reservation_seats_positive_check check (seats > 0)
);

alter table event_reservation
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table event_reservation
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create index event_reservation_club_program_idx on event_reservation (club_program_id);

create trigger event_reservation_set_updated_at after update on event_reservation
for each row when new.updated_at = old.updated_at
begin
  update event_reservation set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table feed_post (
  id text primary key,
  headline text not null,
  post_copy text not null,
  author_name text not null,
  published_at text not null check (published_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (published_at glob '*Z' or published_at glob '*+[0-9][0-9]:[0-9][0-9]' or published_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(published_at) is not null),
  pinned integer not null check (pinned in (0, 1))
);

alter table feed_post
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table feed_post
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger feed_post_set_updated_at after update on feed_post
for each row when new.updated_at = old.updated_at
begin
  update feed_post set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

create table membership_application (
  id text primary key,
  applicant_name text not null,
  email text not null,
  plan_name text not null,
  status text not null,
  submitted_at text not null check (submitted_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (submitted_at glob '*Z' or submitted_at glob '*+[0-9][0-9]:[0-9][0-9]' or submitted_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(submitted_at) is not null),
  reviewed_at text check (reviewed_at is null or reviewed_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (reviewed_at glob '*Z' or reviewed_at glob '*+[0-9][0-9]:[0-9][0-9]' or reviewed_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(reviewed_at) is not null),
  reviewed_by text
);

alter table membership_application
add column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);

alter table membership_application
add column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);

create trigger membership_application_set_updated_at after update on membership_application
for each row when new.updated_at = old.updated_at
begin
  update membership_application set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;
end;

insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '9d68f90ad43ee166') on conflict (id) do update set fingerprint = excluded.fingerprint;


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
