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
