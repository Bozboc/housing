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
