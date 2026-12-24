-- LOCAL TEST ONLY. Supabase already provides these; never run this on Supabase.
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique
);
create table if not exists auth._ctx (k text primary key, v text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif((select v from auth._ctx where k='uid'), '')::uuid
$$;
create or replace function auth.set_uid(p uuid) returns void language sql as $$
  insert into auth._ctx(k,v) values ('uid', p::text)
  on conflict (k) do update set v = excluded.v
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce((select v from auth._ctx where k='role'), 'authenticated')
$$;
