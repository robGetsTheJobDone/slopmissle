-- Generated from a relational IR migration plan. Review before applying.

create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);

create or replace function slopmissle_app_set_updated_at() returns trigger as $$
begin
  new.updated_at = current_timestamp;
  return new;
end;
$$ language plpgsql;

create table household (
  id uuid primary key,
  name text not null,
  primary_email text not null
);

alter table household
add column created_at timestamptz not null default current_timestamp;

alter table household
add column updated_at timestamptz not null default current_timestamp;

create trigger household_set_updated_at before update on household
for each row execute function slopmissle_app_set_updated_at();

create table membership_plan (
  id uuid primary key,
  name text not null,
  monthly_fee_cents integer not null,
  guest_allowance integer not null,
  active boolean not null
);

alter table membership_plan
add column created_at timestamptz not null default current_timestamp;

alter table membership_plan
add column updated_at timestamptz not null default current_timestamp;

create trigger membership_plan_set_updated_at before update on membership_plan
for each row execute function slopmissle_app_set_updated_at();

create table membership_account (
  id uuid primary key,
  household_id text not null,
  household_name text not null,
  member_name text not null,
  email text not null,
  plan_name text not null,
  monthly_fee_cents integer not null,
  balance_cents integer not null,
  status text not null,
  auto_pay boolean not null,
  active boolean not null,
  household_link_id uuid,
  constraint membership_account_household_link_fk foreign key (household_link_id) references household (id),
  constraint membership_account_membership_fee_positive_check check (monthly_fee_cents > 0),
  constraint membership_account_membership_balance_nonnegative_check check (balance_cents >= 0)
);

alter table membership_account
add column created_at timestamptz not null default current_timestamp;

alter table membership_account
add column updated_at timestamptz not null default current_timestamp;

create index membership_account_household_link_idx on membership_account (household_link_id);

create trigger membership_account_set_updated_at before update on membership_account
for each row execute function slopmissle_app_set_updated_at();

create table family_member (
  id uuid primary key,
  household_id text not null,
  full_name text not null,
  relationship text not null,
  email text not null,
  active boolean not null,
  household_link_id uuid,
  constraint family_member_household_link_fk foreign key (household_link_id) references household (id)
);

alter table family_member
add column created_at timestamptz not null default current_timestamp;

alter table family_member
add column updated_at timestamptz not null default current_timestamp;

create index family_member_household_link_idx on family_member (household_link_id);

create trigger family_member_set_updated_at before update on family_member
for each row execute function slopmissle_app_set_updated_at();

create table payment (
  id uuid primary key,
  account_id text not null,
  amount_cents integer not null,
  status text not null,
  provider_reference text,
  ledger_account_id uuid,
  constraint payment_ledger_account_fk foreign key (ledger_account_id) references membership_account (id),
  constraint payment_payment_amount_positive_check check (amount_cents > 0)
);

alter table payment
add column created_at timestamptz not null default current_timestamp;

alter table payment
add column updated_at timestamptz not null default current_timestamp;

create index payment_ledger_account_idx on payment (ledger_account_id);

create trigger payment_set_updated_at before update on payment
for each row execute function slopmissle_app_set_updated_at();

create table billing_statement (
  id uuid primary key,
  account_id text not null,
  member_name text not null,
  member_email text not null,
  description text not null,
  billing_period text not null,
  issued_at date not null,
  due_at date not null,
  amount_cents integer not null,
  status text not null,
  paid_at timestamptz,
  billed_account_id uuid,
  constraint billing_statement_billed_account_fk foreign key (billed_account_id) references membership_account (id),
  constraint billing_statement_billing_statement_amount_positive_check check (amount_cents > 0)
);

alter table billing_statement
add column created_at timestamptz not null default current_timestamp;

alter table billing_statement
add column updated_at timestamptz not null default current_timestamp;

create index billing_statement_billed_account_idx on billing_statement (billed_account_id);

create trigger billing_statement_set_updated_at before update on billing_statement
for each row execute function slopmissle_app_set_updated_at();

create table venue (
  id uuid primary key,
  name text not null,
  capacity integer not null
);

alter table venue
add column created_at timestamptz not null default current_timestamp;

alter table venue
add column updated_at timestamptz not null default current_timestamp;

create trigger venue_set_updated_at before update on venue
for each row execute function slopmissle_app_set_updated_at();

create table club_event (
  id uuid primary key,
  event_name text not null,
  event_category text not null,
  description text not null,
  venue_name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer not null,
  booked integer not null,
  ticket_price_cents integer not null,
  sales_open boolean not null,
  published boolean not null,
  venue_id uuid,
  constraint club_event_venue_fk foreign key (venue_id) references venue (id),
  constraint club_event_event_capacity_positive_check check (capacity > 0),
  constraint club_event_event_ticket_price_nonnegative_check check (ticket_price_cents >= 0)
);

alter table club_event
add column created_at timestamptz not null default current_timestamp;

alter table club_event
add column updated_at timestamptz not null default current_timestamp;

create index club_event_venue_idx on club_event (venue_id);

create trigger club_event_set_updated_at before update on club_event
for each row execute function slopmissle_app_set_updated_at();

create table event_reservation (
  id uuid primary key,
  event_id text not null,
  event_name text not null,
  member_email text not null,
  seats integer not null,
  total_cents integer not null,
  purchased_at timestamptz not null,
  status text not null,
  club_program_id uuid,
  constraint event_reservation_club_program_fk foreign key (club_program_id) references club_event (id),
  constraint event_reservation_reservation_seats_positive_check check (seats > 0)
);

alter table event_reservation
add column created_at timestamptz not null default current_timestamp;

alter table event_reservation
add column updated_at timestamptz not null default current_timestamp;

create index event_reservation_club_program_idx on event_reservation (club_program_id);

create trigger event_reservation_set_updated_at before update on event_reservation
for each row execute function slopmissle_app_set_updated_at();

create table feed_post (
  id uuid primary key,
  headline text not null,
  post_copy text not null,
  author_name text not null,
  published_at timestamptz not null,
  pinned boolean not null
);

alter table feed_post
add column created_at timestamptz not null default current_timestamp;

alter table feed_post
add column updated_at timestamptz not null default current_timestamp;

create trigger feed_post_set_updated_at before update on feed_post
for each row execute function slopmissle_app_set_updated_at();

create table membership_application (
  id uuid primary key,
  applicant_name text not null,
  email text not null,
  plan_name text not null,
  status text not null,
  submitted_at timestamptz not null,
  reviewed_at timestamptz,
  reviewed_by text
);

alter table membership_application
add column created_at timestamptz not null default current_timestamp;

alter table membership_application
add column updated_at timestamptz not null default current_timestamp;

create trigger membership_application_set_updated_at before update on membership_application
for each row execute function slopmissle_app_set_updated_at();

insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '9d68f90ad43ee166') on conflict (id) do update set fingerprint = excluded.fingerprint;


-- Slopmissle transactional outbox.
create table if not exists slopmissle_outbox_events (
  id text primary key,
  event_name text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null,
  next_attempt_at timestamptz not null,
  occurred_at timestamptz not null,
  lease_owner text,
  lease_until timestamptz,
  last_error text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists slopmissle_outbox_pending_idx
  on slopmissle_outbox_events (next_attempt_at, id) where status = 'pending';

create table if not exists slopmissle_outbox_attempts (
  event_id text not null references slopmissle_outbox_events(id) on delete cascade,
  attempt integer not null,
  worker_id text not null,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  started_at timestamptz not null,
  completed_at timestamptz,
  error text,
  primary key (event_id, attempt)
);
