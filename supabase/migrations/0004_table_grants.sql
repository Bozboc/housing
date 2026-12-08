-- Newer Supabase projects do not auto-grant table access to the API roles.
-- Row Level Security policies still decide which rows each user can touch.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on audit_log from authenticated;
grant select on audit_log to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
notify pgrst, 'reload schema';
