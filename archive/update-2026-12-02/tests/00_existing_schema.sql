-- =====================================================================
-- LOCAL TEST ONLY — a faithful copy of the live schema, rebuilt from the
-- Supabase schema diagram, so migrations can be tested before they run
-- against the real database. Never run this on Supabase.
-- =====================================================================
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create table if not exists auth._ctx (k text primary key, v text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif((select v from auth._ctx where k='uid'),'')::uuid $$;
create or replace function auth.set_uid(p uuid) returns void language sql as $$
  insert into auth._ctx(k,v) values ('uid',p::text)
  on conflict (k) do update set v=excluded.v $$;

do $$ begin create type public.app_role as enum ('student','tutor','admin','owner'); exception when duplicate_object then null; end $$;
do $$ begin create type public.service_type as enum ('tutoring','lab','project','assignment_help'); exception when duplicate_object then null; end $$;
do $$ begin create type public.class_format as enum ('one_to_one','group'); exception when duplicate_object then null; end $$;
do $$ begin create type public.class_mode as enum ('online','in_person','hybrid'); exception when duplicate_object then null; end $$;
do $$ begin create type public.offering_status as enum ('draft','published','paused','archived'); exception when duplicate_object then null; end $$;
do $$ begin create type public.offering_scope as enum ('university','faculty','open'); exception when duplicate_object then null; end $$;
do $$ begin create type public.price_model as enum ('per_course','per_session','per_month'); exception when duplicate_object then null; end $$;
do $$ begin create type public.enrollment_status as enum ('trial','active','completed','cancelled','disputed'); exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text, full_name text, avatar_url text,
  role public.app_role not null default 'student',
  university_id uuid, faculty_id uuid,
  is_banned bool not null default false,
  created_at timestamptz not null default now());

create table if not exists public.tutor_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text, university_id uuid, faculty_id uuid, bio text,
  is_active bool not null default true,
  rating_public numeric, rating_count int4 not null default 0,
  created_at timestamptz not null default now(), avatar_url text);

create table if not exists public.offerings (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid,
  service public.service_type not null default 'tutoring',
  format public.class_format not null default 'one_to_one',
  mode public.class_mode not null default 'online',
  price_bdt int4 not null default 0,
  trial_days int4 not null default 7,
  max_students int4,
  description text,
  status public.offering_status not null default 'draft',
  created_at timestamptz not null default now(),
  scope public.offering_scope not null default 'university',
  price_model public.price_model not null default 'per_course',
  teaching_style text, starts_at timestamptz, duration_weeks int4);

create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status public.enrollment_status not null default 'trial',
  trial_started_at timestamptz, trial_ends_at timestamptz,
  trial_extended_days int4 not null default 0,
  completed_at timestamptz, dispute_note text,
  created_at timestamptz not null default now());

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid references public.enrollments(id) on delete cascade,
  tutor_id uuid references public.profiles(id) on delete cascade,
  student_id uuid references public.profiles(id) on delete cascade,
  rating int4 check (rating between 1 and 5), comment text,
  created_at timestamptz not null default now());

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.profiles(id) on delete cascade,
  tutor_id uuid references public.profiles(id) on delete cascade,
  offering_id uuid references public.offerings(id) on delete cascade,
  body text not null, answer text, answered_at timestamptz,
  created_at timestamptz not null default now());

create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings(id) on delete cascade,
  starts_at timestamptz, ends_at timestamptz,
  meeting_url text, recording_url text, topic text,
  cancelled bool not null default false, reminded bool not null default false,
  created_at timestamptz not null default now());

create table if not exists public.schedule_rules (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings(id) on delete cascade,
  weekday int2, start_time time, duration_min int4,
  created_at timestamptz not null default now());
