-- Core schema: multi-tenant housing association platform
-- Run in Supabase SQL editor (or via `supabase db push`).

create extension if not exists pgcrypto;

-- ───────── Enums ─────────
create type member_role as enum ('RESIDENT', 'CARETAKER', 'ADMIN');
create type resident_type as enum ('OWNER', 'TENANT');
create type member_status as enum ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'REVOKED');
create type flat_status as enum ('OCCUPIED', 'VACANT');
create type week_status as enum ('OPEN', 'LOCKED', 'BILLED');
create type payment_status as enum ('UNPAID', 'PAID', 'PARTIAL');

-- ───────── Tables ─────────
create table associations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  currency text not null default 'INR',
  settings_json jsonb not null default '{}'::jsonb,
  enabled_modules jsonb not null default '{"water_tanker_billing": true, "monthly_maintenance": false, "notices": false}'::jsonb,
  created_at timestamptz not null default now()
);

create table flats (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations(id) on delete cascade,
  flat_number text not null,
  block text,
  floor int,
  status flat_status not null default 'OCCUPIED',
  default_headcount int check (default_headcount >= 0),
  unique (association_id, flat_number)
);

-- global user identity (mirrors auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  phone text,
  full_name text,
  created_at timestamptz not null default now()
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  association_id uuid not null references associations(id) on delete cascade,
  flat_id uuid references flats(id) on delete set null,
  role member_role not null default 'RESIDENT',
  resident_type resident_type,
  status member_status not null default 'PENDING_APPROVAL',
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, association_id, flat_id)
);
create index on memberships (user_id);
create index on memberships (association_id, status);

create table billing_weeks (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations(id) on delete cascade,
  week_number int not null,
  start_date date not null,
  end_date date not null,
  status week_status not null default 'OPEN',
  gross_cost numeric(12,2),
  prev_balance numeric(12,2) not null default 0,   -- + surplus / - shortfall carried in
  net_total_cost numeric(12,0),
  total_headcount int,
  cost_per_head numeric(12,2),
  carry_forward_balance numeric(12,2),             -- + surplus / - shortfall carried out
  locked_by uuid references profiles(id),
  locked_at timestamptz,
  unique (association_id, week_number),
  check (end_date >= start_date)
);

create table tanker_entries (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references billing_weeks(id) on delete cascade,
  delivery_date date not null,
  amount numeric(12,2) not null check (amount >= 0),
  vendor_name text,
  capacity_liters int,
  invoice_number text,
  receipt_url text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table headcounts (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references billing_weeks(id) on delete cascade,
  flat_id uuid not null references flats(id) on delete cascade,
  count int check (count >= 0),                    -- NULL = unreported, 0 = confirmed away/vacant
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now(),
  unique (week_id, flat_id)
);

create table billing_cycles (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations(id) on delete cascade,
  label text not null,
  published_at timestamptz not null default now(),
  published_by uuid references profiles(id)
);

create table billing_cycle_weeks (
  cycle_id uuid not null references billing_cycles(id) on delete cascade,
  week_id uuid not null unique references billing_weeks(id),   -- a week belongs to one cycle
  primary key (cycle_id, week_id)
);

create table flat_invoices (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references billing_cycles(id) on delete cascade,
  flat_id uuid not null references flats(id) on delete cascade,
  grand_total numeric(12,2) not null,
  payment_status payment_status not null default 'UNPAID',
  paid_at timestamptz,
  payment_note text,
  unique (cycle_id, flat_id)
);

create table audit_log (
  id bigint generated always as identity primary key,
  association_id uuid,
  actor_id uuid,
  action text not null,
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index on audit_log (association_id, created_at desc);

-- ───────── Auth helpers ─────────
create or replace function is_member(assoc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m
    where m.user_id = auth.uid() and m.association_id = assoc and m.status = 'ACTIVE');
$$;

create or replace function has_role(assoc uuid, roles member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m
    where m.user_id = auth.uid() and m.association_id = assoc
      and m.status = 'ACTIVE' and m.role = any(roles));
$$;

create or replace function is_flat_member(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m
    where m.user_id = auth.uid() and m.flat_id = f and m.status = 'ACTIVE');
$$;

create or replace function week_assoc(w uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select association_id from billing_weeks where id = w;
$$;

-- ───────── Profile auto-creation ─────────
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, phone, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ───────── Audit + stamping triggers ─────────
create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare assoc uuid; rec jsonb;
begin
  rec := to_jsonb(coalesce(new, old));
  assoc := coalesce(
    (rec->>'association_id')::uuid,
    case when rec ? 'week_id' then week_assoc((rec->>'week_id')::uuid) end,
    case when tg_table_name = 'billing_weeks' then (rec->>'association_id')::uuid end);
  insert into audit_log (association_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (assoc, auth.uid(), tg_op, tg_table_name, rec->>'id',
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create trigger audit_memberships after insert or update or delete on memberships for each row execute function audit_row();
create trigger audit_tankers after insert or update or delete on tanker_entries for each row execute function audit_row();
create trigger audit_headcounts after insert or update or delete on headcounts for each row execute function audit_row();
create trigger audit_weeks after insert or update or delete on billing_weeks for each row execute function audit_row();
create trigger audit_invoices after update on flat_invoices for each row execute function audit_row();

create or replace function stamp_headcount() returns trigger
language plpgsql as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger stamp_headcount_trg before insert or update on headcounts
  for each row execute function stamp_headcount();

create or replace function stamp_tanker() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  return new;
end $$;
create trigger stamp_tanker_trg before insert on tanker_entries
  for each row execute function stamp_tanker();

-- Block edits to tankers/headcounts unless the week is OPEN
create or replace function require_open_week() returns trigger
language plpgsql security definer set search_path = public as $$
declare w uuid; st week_status;
begin
  w := coalesce(new.week_id, old.week_id);
  select status into st from billing_weeks where id = w;
  if st <> 'OPEN' then
    raise exception 'Week is % - unlock it before editing', st;
  end if;
  return coalesce(new, old);
end $$;
create trigger tanker_open_only before insert or update or delete on tanker_entries
  for each row execute function require_open_week();
create trigger headcount_open_only before insert or update or delete on headcounts
  for each row execute function require_open_week();

-- ───────── Row Level Security ─────────
alter table associations enable row level security;
alter table flats enable row level security;
alter table profiles enable row level security;
alter table memberships enable row level security;
alter table billing_weeks enable row level security;
alter table tanker_entries enable row level security;
alter table headcounts enable row level security;
alter table billing_cycles enable row level security;
alter table billing_cycle_weeks enable row level security;
alter table flat_invoices enable row level security;
alter table audit_log enable row level security;

-- associations
create policy assoc_select on associations for select using (is_member(id));
create policy assoc_update on associations for update using (has_role(id, array['ADMIN']::member_role[]));

-- flats
create policy flats_select on flats for select using (is_member(association_id));
create policy flats_admin on flats for all
  using (has_role(association_id, array['ADMIN']::member_role[]))
  with check (has_role(association_id, array['ADMIN']::member_role[]));

-- profiles
create policy profiles_self on profiles for select using (id = auth.uid());
create policy profiles_admin_view on profiles for select using (
  exists (select 1 from memberships m where m.user_id = profiles.id
          and has_role(m.association_id, array['ADMIN']::member_role[])));
create policy profiles_update_self on profiles for update using (id = auth.uid());

-- memberships (inserts go through request_flat_access RPC)
create policy mem_select_self on memberships for select using (user_id = auth.uid());
create policy mem_select_admin on memberships for select using (has_role(association_id, array['ADMIN']::member_role[]));
create policy mem_update_admin on memberships for update
  using (has_role(association_id, array['ADMIN']::member_role[]))
  with check (has_role(association_id, array['ADMIN']::member_role[]));

-- billing weeks: everyone active reads; writes only via RPC
create policy weeks_select on billing_weeks for select using (is_member(association_id));

-- tanker entries: all members read, caretaker/admin write
create policy tanker_select on tanker_entries for select using (is_member(week_assoc(week_id)));
create policy tanker_write on tanker_entries for all
  using (has_role(week_assoc(week_id), array['CARETAKER','ADMIN']::member_role[]))
  with check (has_role(week_assoc(week_id), array['CARETAKER','ADMIN']::member_role[]));

-- headcounts: caretaker/admin see + edit all; residents see + edit their own flat
create policy hc_select on headcounts for select using (
  has_role(week_assoc(week_id), array['CARETAKER','ADMIN']::member_role[]) or is_flat_member(flat_id));
create policy hc_staff_write on headcounts for all
  using (has_role(week_assoc(week_id), array['CARETAKER','ADMIN']::member_role[]))
  with check (has_role(week_assoc(week_id), array['CARETAKER','ADMIN']::member_role[]));
create policy hc_resident_update on headcounts for update
  using (is_flat_member(flat_id)) with check (is_flat_member(flat_id));

-- cycles / invoices
create policy cycles_select on billing_cycles for select using (is_member(association_id));
create policy cyc_weeks_select on billing_cycle_weeks for select using (
  exists (select 1 from billing_cycles c where c.id = cycle_id and is_member(c.association_id)));
create policy inv_select on flat_invoices for select using (
  exists (select 1 from billing_cycles c where c.id = cycle_id
          and has_role(c.association_id, array['CARETAKER','ADMIN']::member_role[]))
  or is_flat_member(flat_id));
create policy inv_update_admin on flat_invoices for update using (
  exists (select 1 from billing_cycles c where c.id = cycle_id
          and has_role(c.association_id, array['ADMIN']::member_role[])));

-- audit log: admins only
create policy audit_admin on audit_log for select using (has_role(association_id, array['ADMIN']::member_role[]));
