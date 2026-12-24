-- =====================================================================
-- 010 · ACTIVITY, STUDY TIME, MARKS
-- Adds to the existing public schema. Nothing here renames, drops or
-- alters a column you already have — every statement is additive.
--
-- Answers: how many students a tutor has taught, how long each student
-- has studied, what they scored, and a full activity timeline per user.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------- reference
-- offerings.course_id / profiles.university_id are loose uuids today.
-- These give them something to point at. Safe if you already have them.
create table if not exists public.universities (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  email_domains text[] not null default '{}',
  accent text not null default '#1d4ed8',
  is_active bool not null default true,
  created_at timestamptz not null default now());

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  university_id uuid references public.universities(id) on delete cascade,
  code text not null,
  title text not null,
  department text,
  is_active bool not null default true,
  created_at timestamptz not null default now());
create unique index if not exists courses_uni_code_uniq
  on public.courses(university_id, upper(code));
create index if not exists courses_code_trgm
  on public.courses using gin (code gin_trgm_ops);

-- =====================================================================
-- 1. ATTENDANCE — who was actually in the class, and for how long
-- =====================================================================
do $$ begin create type public.attendance_role as enum ('student','tutor');
exception when duplicate_object then null; end $$;

create table if not exists public.session_attendance (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.class_sessions(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  enrollment_id   uuid references public.enrollments(id) on delete set null,
  role            public.attendance_role not null default 'student',
  joined_at       timestamptz,
  left_at         timestamptz,
  active_seconds  int not null default 0,      -- summed from heartbeats
  heartbeats      int not null default 0,
  present_minutes int generated always as (active_seconds / 60) stored,
  verified        bool not null default false, -- met the attendance threshold
  confidence      numeric(3,2) not null default 0,
  anomalies       text[] not null default '{}',
  created_at      timestamptz not null default now(),
  unique (session_id, user_id));

create index if not exists attendance_user_idx  on public.session_attendance(user_id, created_at desc);
create index if not exists attendance_sess_idx  on public.session_attendance(session_id);
create index if not exists attendance_enrol_idx on public.session_attendance(enrollment_id);

-- ---- heartbeat ingestion: the client pings while the tab is active
create or replace function public.record_heartbeat(
  p_session uuid, p_user uuid default null, p_seconds int default 15
) returns public.session_attendance
language plpgsql security definer set search_path = public as $$
declare a public.session_attendance%rowtype; v_user uuid; v_role public.attendance_role;
        v_enrol uuid; v_sched int;
begin
  v_user := coalesce(p_user, auth.uid());
  if v_user is null then raise exception 'no user' using errcode='28000'; end if;

  select case when o.tutor_id = v_user then 'tutor' else 'student' end
    into v_role
    from public.class_sessions s join public.offerings o on o.id = s.offering_id
   where s.id = p_session;

  select e.id into v_enrol from public.enrollments e
    join public.class_sessions s on s.offering_id = e.offering_id
   where s.id = p_session and e.student_id = v_user limit 1;

  insert into public.session_attendance (session_id, user_id, enrollment_id, role,
                                         joined_at, active_seconds, heartbeats)
  values (p_session, v_user, v_enrol, coalesce(v_role,'student'), now(), p_seconds, 1)
  on conflict (session_id, user_id) do update
    set active_seconds = public.session_attendance.active_seconds + excluded.active_seconds,
        heartbeats     = public.session_attendance.heartbeats + 1,
        left_at        = now(),
        joined_at      = coalesce(public.session_attendance.joined_at, excluded.joined_at)
  returning * into a;

  -- verified once the student has been present for most of the scheduled time
  select greatest(extract(epoch from (s.ends_at - s.starts_at))/60, 1)::int into v_sched
    from public.class_sessions s where s.id = p_session;

  update public.session_attendance
     set verified = (active_seconds / 60.0) >= (coalesce(v_sched,60) * 0.6),
         confidence = least(round((heartbeats::numeric / greatest(coalesce(v_sched,60)*4,1)), 2), 1.00)
   where id = a.id returning * into a;

  return a;
end $$;

-- =====================================================================
-- 2. STUDY TIME — daily rollup, so a profile page is one indexed read
-- =====================================================================
create table if not exists public.study_time_daily (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  day        date not null,
  minutes    int  not null default 0,
  sessions   int  not null default 0,
  courses    int  not null default 0,
  primary key (user_id, day));
create index if not exists study_day_idx on public.study_time_daily(user_id, day desc);

create or replace function public.rebuild_study_day(p_user uuid, p_day date)
returns void language sql security definer set search_path = public as $$
  insert into public.study_time_daily (user_id, day, minutes, sessions, courses)
  select p_user, p_day,
         coalesce(sum(sa.active_seconds)/60, 0)::int,
         count(*)::int,
         count(distinct o.course_id)::int
    from public.session_attendance sa
    join public.class_sessions cs on cs.id = sa.session_id
    join public.offerings o       on o.id = cs.offering_id
   where sa.user_id = p_user
     and (coalesce(cs.starts_at, sa.created_at))::date = p_day
  on conflict (user_id, day) do update
     set minutes = excluded.minutes, sessions = excluded.sessions, courses = excluded.courses;
$$;

create or replace function public.tg_attendance_rollup() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  select coalesce(cs.starts_at, new.created_at)::date into d
    from public.class_sessions cs where cs.id = new.session_id;
  perform public.rebuild_study_day(new.user_id, coalesce(d, current_date));
  return new;
end $$;

drop trigger if exists trg_attendance_rollup on public.session_attendance;
create trigger trg_attendance_rollup
  after insert or update of active_seconds on public.session_attendance
  for each row execute function public.tg_attendance_rollup();

-- current study streak, in days
create or replace function public.study_streak(p_user uuid)
returns int language sql stable as $$
  with d as (
    select day, row_number() over (order by day desc) rn
      from public.study_time_daily
     where user_id = p_user and minutes > 0
       and day <= current_date
  )
  select coalesce(count(*), 0)::int from d
   where day = current_date - (rn - 1) * interval '1 day';
$$;

-- =====================================================================
-- 3. MARKS — quizzes and assessments
-- =====================================================================
do $$ begin create type public.assessment_kind as enum
  ('quiz','practice','diagnostic','screening','exam_prep');
exception when duplicate_object then null; end $$;

create table if not exists public.assessments (
  id          uuid primary key default gen_random_uuid(),
  offering_id uuid references public.offerings(id) on delete cascade,
  session_id  uuid references public.class_sessions(id) on delete set null,
  course_id   uuid references public.courses(id) on delete set null,
  title       text not null,
  kind        public.assessment_kind not null default 'quiz',
  total_marks numeric(6,2) not null default 10,
  question_count int not null default 0,
  concepts    text[] not null default '{}',
  created_by  uuid references public.profiles(id) on delete set null,
  is_published bool not null default true,
  created_at  timestamptz not null default now());
create index if not exists assessments_offering_idx on public.assessments(offering_id);

create table if not exists public.assessment_results (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  attempt       int  not null default 1,
  score         numeric(6,2) not null default 0,
  total         numeric(6,2) not null default 10,
  percent       numeric(5,2) generated always as
                  (case when total > 0 then round(score * 100 / total, 2) else 0 end) stored,
  correct_count int not null default 0,
  wrong_count   int not null default 0,
  duration_seconds int not null default 0,
  concept_scores jsonb not null default '{}',   -- {"recursion":0.4,"pointers":0.9}
  started_at    timestamptz, submitted_at timestamptz not null default now(),
  unique (assessment_id, user_id, attempt));
create index if not exists results_user_idx on public.assessment_results(user_id, submitted_at desc);

-- weakest concepts for a student, for the "what to work on" panel
create or replace function public.weak_concepts(p_user uuid, p_limit int default 5)
returns table (concept text, mastery numeric, attempts int)
language sql stable as $$
  select k.key::text,
         round(avg((k.value)::numeric), 2),
         count(*)::int
    from public.assessment_results r,
         lateral jsonb_each_text(r.concept_scores) k(key, value)
   where r.user_id = p_user
     and k.value ~ '^[0-9.]+$'
   group by k.key
   order by 2 asc
   limit p_limit;
$$;

-- =====================================================================
-- 4. ACTIVITY EVENTS — the timeline behind the Activity tab
-- =====================================================================
do $$ begin create type public.activity_kind as enum (
  'enrolled','trial_started','trial_ended',
  'class_attended','class_missed','class_taught','class_scheduled',
  'quiz_taken','quiz_passed','quiz_improved',
  'review_left','review_received',
  'question_asked','question_answered',
  'payment_made','payout_received',
  'course_completed','offering_created',
  'streak_milestone','badge_earned','profile_updated'
); exception when duplicate_object then null; end $$;

create table if not exists public.activity_events (
  id           bigserial primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  actor_id     uuid references public.profiles(id) on delete set null,
  kind         public.activity_kind not null,
  title        text not null,
  detail       text,
  subject_type text,
  subject_id   uuid,
  offering_id  uuid references public.offerings(id) on delete set null,
  course_id    uuid references public.courses(id) on delete set null,
  value_num    numeric,                 -- minutes, marks, taka — whatever the kind implies
  meta         jsonb not null default '{}',
  is_public    bool not null default true,
  at           timestamptz not null default now());

create index if not exists activity_user_idx   on public.activity_events(user_id, at desc);
create index if not exists activity_kind_idx   on public.activity_events(user_id, kind, at desc);
create index if not exists activity_course_idx on public.activity_events(course_id, at desc);

create or replace function public.log_activity(
  p_user uuid, p_kind public.activity_kind, p_title text,
  p_detail text default null, p_subject_type text default null,
  p_subject_id uuid default null, p_offering uuid default null,
  p_course uuid default null, p_value numeric default null,
  p_meta jsonb default '{}', p_actor uuid default null
) returns bigint language sql security definer set search_path = public as $$
  insert into public.activity_events
    (user_id, actor_id, kind, title, detail, subject_type, subject_id,
     offering_id, course_id, value_num, meta)
  values (p_user, p_actor, p_kind, p_title, p_detail, p_subject_type, p_subject_id,
          p_offering, p_course, p_value, p_meta)
  returning id;
$$;

-- ---------------------------------------------------- auto-log triggers
create or replace function public.tg_log_enrollment() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_title text; v_course uuid; v_tutor uuid;
begin
  select o.course_id, o.tutor_id into v_course, v_tutor
    from public.offerings o where o.id = new.offering_id;

  if tg_op = 'INSERT' then
    perform public.log_activity(new.student_id,
      (case when new.status = 'trial' then 'trial_started' else 'enrolled' end)::public.activity_kind,
      (case when new.status = 'trial' then 'Started a free trial' else 'Enrolled in a course' end)::text,
      null, 'enrollment', new.id, new.offering_id, v_course, null, '{}', v_tutor);
    if v_tutor is not null then
      perform public.log_activity(v_tutor, 'enrolled'::public.activity_kind, 'A new student joined',
        null, 'enrollment', new.id, new.offering_id, v_course, null, '{}', new.student_id);
    end if;

  elsif tg_op = 'UPDATE' and new.status is distinct from old.status
        and new.status = 'completed' then
    perform public.log_activity(new.student_id, 'course_completed'::public.activity_kind, 'Completed a course',
      null, 'enrollment', new.id, new.offering_id, v_course);
    if v_tutor is not null then
      perform public.log_activity(v_tutor, 'course_completed'::public.activity_kind, 'A student completed the course',
        null, 'enrollment', new.id, new.offering_id, v_course, null, '{}', new.student_id);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_log_enrollment on public.enrollments;
create trigger trg_log_enrollment after insert or update on public.enrollments
  for each row execute function public.tg_log_enrollment();

create or replace function public.tg_log_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_course uuid; v_topic text;
begin
  if not new.verified or (tg_op='UPDATE' and old.verified) then return new; end if;
  select o.course_id, cs.topic into v_course, v_topic
    from public.class_sessions cs join public.offerings o on o.id = cs.offering_id
   where cs.id = new.session_id;

  perform public.log_activity(new.user_id,
    (case when new.role = 'tutor' then 'class_taught' else 'class_attended' end)::public.activity_kind,
    (case when new.role = 'tutor' then 'Taught a class' else 'Attended a class' end)::text,
    v_topic, 'class_session', new.session_id, null, v_course,
    (new.active_seconds/60)::numeric);
  return new;
end $$;

drop trigger if exists trg_log_attendance on public.session_attendance;
create trigger trg_log_attendance after insert or update of verified on public.session_attendance
  for each row execute function public.tg_log_attendance();

create or replace function public.tg_log_result() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.assessments%rowtype; prev numeric;
begin
  select * into a from public.assessments where id = new.assessment_id;
  perform public.log_activity(new.user_id, 'quiz_taken'::public.activity_kind,
    'Scored ' || new.score || '/' || new.total || ' on ' || coalesce(a.title,'a quiz'),
    null, 'assessment', new.assessment_id, a.offering_id, a.course_id, new.percent);

  if new.percent >= 80 then
    perform public.log_activity(new.user_id, 'quiz_passed'::public.activity_kind,
      'Passed ' || coalesce(a.title,'a quiz') || ' with ' || new.percent || '%',
      null, 'assessment', new.assessment_id, a.offering_id, a.course_id, new.percent);
  end if;

  select percent into prev from public.assessment_results
   where assessment_id = new.assessment_id and user_id = new.user_id
     and attempt < new.attempt order by attempt desc limit 1;
  if prev is not null and new.percent > prev then
    perform public.log_activity(new.user_id, 'quiz_improved'::public.activity_kind,
      'Improved from ' || prev || '% to ' || new.percent || '%',
      null, 'assessment', new.assessment_id, a.offering_id, a.course_id, new.percent - prev);
  end if;
  return new;
end $$;

drop trigger if exists trg_log_result on public.assessment_results;
create trigger trg_log_result after insert on public.assessment_results
  for each row execute function public.tg_log_result();

create or replace function public.tg_log_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.log_activity(new.student_id, 'review_left'::public.activity_kind, 'Left a review',
    new.comment, 'review', new.id, null, null, new.rating, '{}', new.tutor_id);
  if new.tutor_id is not null then
    perform public.log_activity(new.tutor_id, 'review_received'::public.activity_kind,
      'Received a ' || new.rating || '-star review', new.comment,
      'review', new.id, null, null, new.rating, '{}', new.student_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_log_review on public.reviews;
create trigger trg_log_review after insert on public.reviews
  for each row execute function public.tg_log_review();

create or replace function public.tg_log_question() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.student_id, 'question_asked'::public.activity_kind, 'Asked a question',
      left(new.body, 160), 'question', new.id, new.offering_id, null, null, '{}', new.tutor_id);
  elsif new.answered_at is not null and old.answered_at is null then
    perform public.log_activity(new.tutor_id, 'question_answered'::public.activity_kind, 'Answered a question',
      left(new.answer, 160), 'question', new.id, new.offering_id, null, null, '{}', new.student_id);
    perform public.log_activity(new.student_id, 'question_answered'::public.activity_kind, 'Your question was answered',
      left(new.answer, 160), 'question', new.id, new.offering_id, null, null, '{}', new.tutor_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_log_question on public.questions;
create trigger trg_log_question after insert or update on public.questions
  for each row execute function public.tg_log_question();
