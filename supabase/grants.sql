grant usage on schema public to anon, authenticated, service_role;

grant select on table profiles, devices, runs, audit to anon, authenticated;
grant all on table profiles, devices, secrets, codes, commands, runs, audit to service_role;

grant usage, select on all sequences in schema public to service_role;

grant execute on function is_admin() to anon, authenticated, service_role;
grant execute on function new_user() to service_role;
