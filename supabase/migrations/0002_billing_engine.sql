-- Billing engine + RPCs. All billing math is computed server-side.
-- Sign convention: balances are + surplus (over-collected) / - shortfall.

-- ───────── Onboarding RPCs ─────────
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

-- ───────── Weeks ─────────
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

-- ───────── Cycles ─────────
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
