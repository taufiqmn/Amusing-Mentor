-- Test stand-in for the live tables, rebuilt from the columns app.js uses.
-- It is NOT the real schema. Never run this on Supabase.
create role anon nologin; create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
-- These 8 tables copy the live diagram of 27 Dec 2026: names, types and required fields.
-- Defaults, enum labels and the smaller tables below them are inferred from app.js.
create type app_role as enum ('admin','staff','student','tutor');
create type service_type as enum ('course_tutoring','lab_guide','project_supervision','assignment_guide','full_package');
create type class_format as enum ('batch','private');
create type class_mode as enum ('online','online_offline');
create type offering_status as enum ('active','paused');
create type offering_scope as enum ('theory_full','theory_first_half','theory_second_half','lab','assignments','project_individual','project_group');
create type price_model as enum ('per_student','private_session');
create type enrollment_status as enum ('trial','pending_payment','active','completed','disputed');
create table universities(id uuid primary key default gen_random_uuid(), name text, short_name text, email_domains text[] default '{}', is_active boolean default true);
create table faculties(id uuid primary key default gen_random_uuid(), university_id uuid references universities(id), name text);
create table profiles(id uuid primary key default gen_random_uuid(), email text not null, full_name text, avatar_url text, role app_role not null default 'student', university_id uuid references universities(id), faculty_id uuid references faculties(id), is_banned bool not null default false, created_at timestamptz not null default now());
create table staff_members(user_id uuid primary key references profiles(id), permissions text[], active boolean);
create table courses(id uuid primary key default gen_random_uuid(), university_id uuid references universities(id), code text, title text, department text);
create table tutor_profiles(user_id uuid primary key references profiles(id), display_name text not null, university_id uuid not null references universities(id), faculty_id uuid references faculties(id), bio text, is_active bool not null default true, rating_public numeric not null default 0, rating_count int4 not null default 0, created_at timestamptz not null default now(), avatar_url text);
create table offerings(id uuid primary key default gen_random_uuid(), tutor_id uuid not null references tutor_profiles(user_id), course_id uuid not null references courses(id), service service_type not null default 'course_tutoring', format class_format not null default 'batch', mode class_mode not null default 'online', price_bdt int4 not null, trial_days int4 not null default 7 check (trial_days >= 7), max_students int4, description text, status offering_status not null default 'active', created_at timestamptz not null default now(), scope offering_scope, price_model price_model not null default 'per_student', teaching_style text, starts_at timestamptz, duration_weeks int4);
create table enrollments(id uuid primary key default gen_random_uuid(), offering_id uuid not null references offerings(id), student_id uuid not null references profiles(id), status enrollment_status not null default 'trial', trial_started_at timestamptz not null default now(), trial_ends_at timestamptz not null, trial_extended_days int4 not null default 0, completed_at timestamptz, dispute_note text, created_at timestamptz not null default now());
create table class_sessions(id uuid primary key default gen_random_uuid(), offering_id uuid not null references offerings(id), starts_at timestamptz not null, ends_at timestamptz not null, meeting_url text, recording_url text, topic text, cancelled bool not null default false, reminded bool not null default false, created_at timestamptz not null default now());
create table payments(id uuid primary key default gen_random_uuid(), enrollment_id uuid references enrollments(id), student_id uuid, amount_bdt numeric, status text default 'submitted', trx_id text);
create table notifications(id uuid primary key default gen_random_uuid(), user_id uuid, title text, body text, link text, read_at timestamptz, created_at timestamptz default now());
create table course_requests(id uuid primary key default gen_random_uuid(), student_id uuid, university_id uuid, course_id uuid, title text, status text default 'open');
create function enroll_in_offering(p_offering_id uuid) returns uuid language sql security definer as $$ insert into enrollments(student_id, offering_id, trial_ends_at) select auth.uid(), id, now() + make_interval(days => trial_days) from offerings where id = p_offering_id returning id $$;
grant select on universities, courses, offerings, tutor_profiles to anon, authenticated;
grant select, update on profiles to authenticated;
grant select, insert, update on enrollments, class_sessions to authenticated;
grant select on class_sessions to anon;

create schema storage; grant usage on schema storage to authenticated, anon;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security; grant select, insert on storage.objects to authenticated, anon;
