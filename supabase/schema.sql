create table profiles(id uuid primary key references auth.users on delete cascade, org text, admin boolean not null default false, agreed_at timestamptz default now());
create table devices(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles, name text, os text, folder text not null default '', local text not null default '', repo text not null default '', interval_hours integer not null default 24, suspended boolean not null default false, seen timestamptz default now());
create table secrets(device_id uuid primary key references devices on delete cascade, token_hash text unique);
create table codes(code text primary key, user_id uuid references profiles, source uuid references devices, expires timestamptz, used boolean not null default false);
create table commands(id bigint generated always as identity primary key, device_id uuid references devices on delete cascade, kind text, snapshot text);
create table runs(id bigint generated always as identity primary key, device_id uuid references devices on delete cascade, at timestamptz default now(), kind text, ok boolean, snapshot text, ms bigint, detail text);
create table audit(id bigint generated always as identity primary key, at timestamptz default now(), user_id uuid, what text);
create function is_admin() returns boolean language sql security definer set search_path=public as $$ select coalesce((select admin from profiles where id=auth.uid()),false) $$;
create function new_user() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into profiles(id,org) values(new.id,new.raw_user_meta_data->>'org'); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();
do $$ declare t text; begin foreach t in array array['profiles','devices','secrets','codes','commands','runs','audit'] loop execute format('alter table %I enable row level security',t); end loop; end $$;
-- browsers can only read; every write goes through the server
create policy p on profiles for select using (id=auth.uid() or is_admin());
create policy d on devices for select using (user_id=auth.uid() or is_admin());
create policy r on runs for select using (exists(select 1 from devices x where x.id=device_id and (x.user_id=auth.uid() or is_admin())));
create policy a on audit for select using (is_admin());

-- The Node API and admin seed script use the service-role key and need explicit
-- schema/table privileges for PostgREST. RLS remains the browser access boundary.
grant usage on schema public to anon, authenticated, service_role;
grant select on table profiles, devices, runs, audit to anon, authenticated;
grant all on table profiles, devices, secrets, codes, commands, runs, audit to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function is_admin() to anon, authenticated, service_role;
grant execute on function new_user() to service_role;

alter publication supabase_realtime add table devices, runs, audit;
