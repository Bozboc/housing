-- Core schema: multi-tenant housing association platform
-- Run in Supabase SQL editor (or via `supabase db push`).

create extension if not exists pgcrypto;

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Enums â”€â”€â”€â”€â”€â”€â”€â”€â”€
create type member_role as enum ('RESIDENT', 'CARETAKER', 'ADMIN');
create type resident_type as enum ('OWNER', 'TENANT');
create type member_status as enum ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'REVOKED');
create type flat_status as enum ('OCCUPIED', 'VACANT');
create type week_status as enum ('OPEN', 'LOCKED', 'BILLED');
create type payment_status as enum ('UNPAID', 'PAID', 'PARTIAL');

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Tables â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Auth helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Profile auto-creation â”€â”€â”€â”€â”€â”€â”€â”€â”€
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, phone, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Audit + stamping triggers â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Row Level Security â”€â”€â”€â”€â”€â”€â”€â”€â”€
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


-- Billing engine + RPCs. All billing math is computed server-side.
-- Sign convention: balances are + surplus (over-collected) / - shortfall.

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Onboarding RPCs â”€â”€â”€â”€â”€â”€â”€â”€â”€
create or replace function create_association(p_name text, p_address text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  insert into associations (name, address) values (p_name, p_address) returning id into a;
  insert into memberships (user_id, association_id, role, status, reviewed_by, reviewed_at)
  values (auth.uid(), a, 'ADMIN', 'ACTIVE', auth.uid(), now());
  return a;
end $$;

-- Minimal public lookups so a new user can pick society + flat before approval
create or replace function list_associations()
returns table (id uuid, name text) language sql stable security definer set search_path = public as $$
  select id, name from associations order by name;
$$;

create or replace function list_flats(p_assoc uuid)
returns table (id uuid, flat_number text) language sql stable security definer set search_path = public as $$
  select id, flat_number from flats where association_id = p_assoc order by flat_number;
$$;

create or replace function request_flat_access(p_flat uuid, p_type resident_type)
returns uuid language plpgsql security definer set search_path = public as $$
declare a uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select association_id into a from flats where id = p_flat;
  if a is null then raise exception 'Unknown flat'; end if;
  insert into memberships (user_id, association_id, flat_id, role, resident_type, status)
  values (auth.uid(), a, p_flat, 'RESIDENT', p_type, 'PENDING_APPROVAL')
  on conflict (user_id, association_id, flat_id) do update
    set status = 'PENDING_APPROVAL', resident_type = excluded.resident_type
    where memberships.status in ('REJECTED','REVOKED')
  returning id into m;
  return m;
end $$;

create or replace function review_membership(p_membership uuid, p_decision member_status, p_role member_role default null)
returns void language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if p_decision not in ('ACTIVE','REJECTED','REVOKED') then raise exception 'Invalid decision'; end if;
  select association_id into a from memberships where id = p_membership;
  if not has_role(a, array['ADMIN']::member_role[]) then raise exception 'Admin only'; end if;
  update memberships
     set status = p_decision, role = coalesce(p_role, role),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_membership;
end $$;

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Weeks â”€â”€â”€â”€â”€â”€â”€â”€â”€
-- Creates the next week and pre-seeds a headcount row per flat
-- (VACANT => 0, otherwise NULL = unreported).
create or replace function create_week(p_assoc uuid, p_start date, p_end date)
returns uuid language plpgsql security definer set search_path = public as $$
declare w uuid; n int; prev numeric;
begin
  if not has_role(p_assoc, array['ADMIN','CARETAKER']::member_role[]) then raise exception 'Not allowed'; end if;
  select coalesce(max(week_number), 0) + 1 into n from billing_weeks where association_id = p_assoc;
  select carry_forward_balance into prev from billing_weeks
   where association_id = p_assoc and week_number = n - 1 and status <> 'OPEN';
  insert into billing_weeks (association_id, week_number, start_date, end_date, prev_balance)
  values (p_assoc, n, p_start, p_end, coalesce(prev, 0)) returning id into w;
  insert into headcounts (week_id, flat_id, count)
  select w, f.id, case when f.status = 'VACANT' then 0 else null end
    from flats f where f.association_id = p_assoc;
  return w;
end $$;

-- Copy previous week's counts into still-unreported flats
create or replace function copy_previous_week(p_week uuid)
returns int language plpgsql security definer set search_path = public as $$
declare a uuid; n int; prev uuid; c int;
begin
  select association_id, week_number into a, n from billing_weeks where id = p_week;
  if not has_role(a, array['ADMIN','CARETAKER']::member_role[]) then raise exception 'Not allowed'; end if;
  select id into prev from billing_weeks where association_id = a and week_number = n - 1;
  if prev is null then return 0; end if;
  update headcounts h set count = p.count
    from headcounts p
   where h.week_id = p_week and p.week_id = prev and p.flat_id = h.flat_id
     and h.count is null and p.count is not null;
  get diagnostics c = row_count;
  return c;
end $$;

-- Lock: validate, compute, and freeze the week. Returns the number of unreported flats (warning).
create or replace function lock_week(p_week uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  w billing_weeks%rowtype;
  gross numeric; heads int; unreported int;
  prev numeric; adjusted numeric; net numeric; cph numeric; collected numeric;
begin
  select * into w from billing_weeks where id = p_week for update;
  if not has_role(w.association_id, array['ADMIN']::member_role[]) then raise exception 'Admin only'; end if;
  if w.status <> 'OPEN' then raise exception 'Week is not OPEN'; end if;
  if exists (select 1 from billing_weeks where association_id = w.association_id
              and week_number < w.week_number and status = 'OPEN') then
    raise exception 'Lock earlier weeks first (carry-forward depends on them)';
  end if;

  select coalesce(sum(amount), 0) into gross from tanker_entries where week_id = p_week;
  select coalesce(sum(count), 0), count(*) filter (where count is null)
    into heads, unreported from headcounts where week_id = p_week;

  if heads = 0 and gross > 0 then
    raise exception 'Cannot lock: total headcount is 0 while tanker cost is %', gross;
  end if;

  -- previous balance comes from the previous week's frozen carry-forward
  select coalesce(carry_forward_balance, 0) into prev from billing_weeks
   where association_id = w.association_id and week_number = w.week_number - 1 and status <> 'OPEN';
  prev := coalesce(prev, 0);

  adjusted := gross - prev;                 -- surplus reduces cost, shortfall adds
  if adjusted <= 0 or heads = 0 then
    -- nothing to collect this week (e.g. zero-tanker week): balance passes through
    net := 0; cph := 0; collected := 0;
    if adjusted <= 0 then net := 0; end if;
    update billing_weeks set status = 'LOCKED', gross_cost = gross, prev_balance = prev,
      net_total_cost = 0, total_headcount = heads, cost_per_head = 0,
      carry_forward_balance = -adjusted, locked_by = auth.uid(), locked_at = now()
     where id = p_week;
  else
    net := ceil(adjusted);
    cph := ceil(net / heads * 100) / 100;   -- per-head rate rounded UP to 2 decimals
    collected := heads * cph;
    update billing_weeks set status = 'LOCKED', gross_cost = gross, prev_balance = prev,
      net_total_cost = net, total_headcount = heads, cost_per_head = cph,
      carry_forward_balance = collected - adjusted,   -- surplus from rounding
      locked_by = auth.uid(), locked_at = now()
     where id = p_week;
  end if;
  return unreported;
end $$;

-- Unlock the latest locked/billed week (must not be in a published cycle).
create or replace function unlock_week(p_week uuid)
returns void language plpgsql security definer set search_path = public as $$
declare w billing_weeks%rowtype;
begin
  select * into w from billing_weeks where id = p_week for update;
  if not has_role(w.association_id, array['ADMIN']::member_role[]) then raise exception 'Admin only'; end if;
  if w.status = 'OPEN' then raise exception 'Already OPEN'; end if;
  if exists (select 1 from billing_cycle_weeks where week_id = p_week) then
    raise exception 'Week is in a published cycle; use a next-cycle adjustment';
  end if;
  if exists (select 1 from billing_weeks where association_id = w.association_id
              and week_number > w.week_number and status <> 'OPEN') then
    raise exception 'Unlock later weeks first';
  end if;
  update billing_weeks set status = 'OPEN', gross_cost = null, net_total_cost = null,
    total_headcount = null, cost_per_head = null, carry_forward_balance = null,
    locked_by = null, locked_at = null where id = p_week;
end $$;

-- â”€â”€â”€â”€â”€â”€â”€â”€â”€ Cycles â”€â”€â”€â”€â”€â”€â”€â”€â”€
create or replace function publish_cycle(p_assoc uuid, p_label text, p_weeks uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; bad int;
begin
  if not has_role(p_assoc, array['ADMIN']::member_role[]) then raise exception 'Admin only'; end if;
  select count(*) into bad from billing_weeks
   where id = any(p_weeks) and (status <> 'LOCKED' or association_id <> p_assoc);
  if bad > 0 or coalesce(array_length(p_weeks, 1), 0) = 0 then
    raise exception 'All selected weeks must be LOCKED and belong to this association';
  end if;
  insert into billing_cycles (association_id, label, published_by) values (p_assoc, p_label, auth.uid())
    returning id into c;
  insert into billing_cycle_weeks (cycle_id, week_id) select c, unnest(p_weeks);
  insert into flat_invoices (cycle_id, flat_id, grand_total)
  select c, h.flat_id, round(sum(coalesce(h.count, 0) * bw.cost_per_head), 2)
    from headcounts h join billing_weeks bw on bw.id = h.week_id
   where h.week_id = any(p_weeks) group by h.flat_id;
  update billing_weeks set status = 'BILLED' where id = any(p_weeks);
  return c;
end $$;

create or replace function set_payment_status(p_invoice uuid, p_status payment_status, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  select c.association_id into a from flat_invoices i join billing_cycles c on c.id = i.cycle_id where i.id = p_invoice;
  if not has_role(a, array['ADMIN']::member_role[]) then raise exception 'Admin only'; end if;
  update flat_invoices set payment_status = p_status, payment_note = p_note,
    paid_at = case when p_status = 'PAID' then now() end where id = p_invoice;
end $$;

-- Allow unlock of BILLED weeks to be handled by removing the cycle is intentionally NOT supported in Phase 1.

-- Lock down direct execution: authenticated users only
revoke all on function create_association, list_associations, list_flats, request_flat_access,
  review_membership, create_week, copy_previous_week, lock_week, unlock_week, publish_cycle,
  set_payment_status from public, anon;
grant execute on function create_association, list_associations, list_flats, request_flat_access,
  review_membership, create_week, copy_previous_week, lock_week, unlock_week, publish_cycle,
  set_payment_status to authenticated;

-- Invite-only joining: admins create links, residents/caretakers join through them.
-- Run in the Supabase SQL editor after 0001 and 0002.

create table if not exists invites (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations(id) on delete cascade,
  flat_id uuid references flats(id) on delete cascade,      -- null for caretaker invites
  role member_role not null default 'RESIDENT',
  resident_type resident_type,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references profiles(id),
  used_at timestamptz,
  revoked boolean not null default false
);
create index if not exists invites_assoc_idx on invites (association_id, created_at desc);

alter table invites enable row level security;
drop policy if exists invites_admin_select on invites;
drop policy if exists invites_admin_update on invites;
create policy invites_admin_select on invites for select using (has_role(association_id, array['ADMIN']::member_role[]));
create policy invites_admin_update on invites for update
  using (has_role(association_id, array['ADMIN']::member_role[]))
  with check (has_role(association_id, array['ADMIN']::member_role[]));

-- Admin creates an invite. Resident invites need a flat; caretaker invites do not.
create or replace function create_invite(p_flat uuid, p_role member_role, p_type resident_type default null)
returns text language plpgsql security definer set search_path = public as $$
declare assoc uuid; tok text;
begin
  if p_role = 'ADMIN' then raise exception 'Admins cannot be invited; promote a member instead'; end if;
  if p_role = 'RESIDENT' then
    if p_flat is null then raise exception 'Pick a flat for a resident invite'; end if;
    select association_id into assoc from flats where id = p_flat;
  else
    -- caretaker: association comes from the caller's admin membership
    select association_id into assoc from memberships
      where user_id = auth.uid() and status = 'ACTIVE' and role = 'ADMIN' limit 1;
  end if;
  if assoc is null or not has_role(assoc, array['ADMIN']::member_role[]) then
    raise exception 'Only an admin can invite people';
  end if;
  insert into invites (association_id, flat_id, role, resident_type, created_by)
  values (assoc, case when p_role = 'RESIDENT' then p_flat end, p_role,
          case when p_role = 'RESIDENT' then coalesce(p_type, 'OWNER') end, auth.uid())
  returning token into tok;
  return tok;
end $$;

-- Public peek so the join page can say "You're invited to X, flat Y" before signup.
create or replace function get_invite(p_token text)
returns table (valid boolean, reason text, society text, flat_number text, role member_role, resident_type resident_type)
language plpgsql stable security definer set search_path = public as $$
declare i invites; s text; f text;
begin
  select * into i from invites where token = p_token;
  if not found then return query select false, 'This invite link is not valid.', null::text, null::text, null::member_role, null::resident_type; return; end if;
  select name into s from associations where id = i.association_id;
  select flats.flat_number into f from flats where id = i.flat_id;
  if i.revoked then return query select false, 'This invite was cancelled.', s, f, i.role, i.resident_type; return; end if;
  if i.used_at is not null then return query select false, 'This invite has already been used.', s, f, i.role, i.resident_type; return; end if;
  if i.expires_at < now() then return query select false, 'This invite has expired. Ask your admin for a new one.', s, f, i.role, i.resident_type; return; end if;
  return query select true, null::text, s, f, i.role, i.resident_type;
end $$;

-- Signed-in user redeems an invite; membership is ACTIVE immediately (the admin already vetted it).
create or replace function accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i invites; mid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into i from invites where token = p_token for update;
  if not found or i.revoked or i.used_at is not null or i.expires_at < now() then
    raise exception 'This invite is no longer valid';
  end if;
  select id into mid from memberships
    where user_id = auth.uid() and association_id = i.association_id and flat_id is not distinct from i.flat_id;
  if mid is null then
    insert into memberships (user_id, association_id, flat_id, role, resident_type, status, reviewed_by, reviewed_at)
    values (auth.uid(), i.association_id, i.flat_id, i.role, i.resident_type, 'ACTIVE', i.created_by, now())
    returning id into mid;
  else
    update memberships set status = 'ACTIVE', role = i.role, resident_type = i.resident_type,
      reviewed_by = i.created_by, reviewed_at = now() where id = mid;
  end if;
  update invites set used_by = auth.uid(), used_at = now() where id = i.id;
  return mid;
end $$;

-- Joining is now by invite only: close the old pick-a-flat path.
revoke execute on function request_flat_access, list_associations, list_flats from anon, authenticated, public;
revoke all on function create_invite, get_invite, accept_invite from public;
grant execute on function create_invite, accept_invite to authenticated;
grant execute on function get_invite to anon, authenticated;

-- make the API pick up the new functions immediately
notify pgrst, 'reload schema';
-- Newer Supabase projects do not auto-grant table access to the API roles.
-- Row Level Security policies still decide which rows each user can touch.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on audit_log from authenticated;
grant select on audit_log to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
notify pgrst, 'reload schema';
-- A user can belong to only one society (several flats inside it are still fine).
-- Enforced by a trigger so it covers every path: create_association, accept_invite, direct inserts.
create or replace function enforce_single_society() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('REJECTED','REVOKED') then return new; end if;
  if exists (
    select 1 from memberships m
    where m.user_id = new.user_id
      and m.association_id <> new.association_id
      and m.status not in ('REJECTED','REVOKED')
      and m.id is distinct from new.id
  ) then
    raise exception 'You already belong to another society. A user can be a member of only one society.';
  end if;
  return new;
end $$;

drop trigger if exists memberships_single_society on memberships;
create trigger memberships_single_society
  before insert or update of association_id, status on memberships
  for each row execute function enforce_single_society();

notify pgrst, 'reload schema';
