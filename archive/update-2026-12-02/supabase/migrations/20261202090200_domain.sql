-- =====================================================================
-- 003 · DOMAIN
-- Money-bearing records. If your app already has courses/enrolments in
-- public.*, see docs/ADOPTION.md — every table here carries external_ref
-- so it can be mapped to an existing row instead of replacing it.
-- =====================================================================

do $$ begin create type am.user_role as enum ('student','mentor','moderator','admin','owner');
exception when duplicate_object then null; end $$;
do $$ begin create type am.enrolment_status as enum
  ('trial','awaiting_payment','active','completed','cancelled','refunded','suspended');
exception when duplicate_object then null; end $$;
do $$ begin create type am.session_state as enum
  ('scheduled','in_progress','delivered','confirmed','no_show_student','no_show_mentor','cancelled','disputed','void');
exception when duplicate_object then null; end $$;
do $$ begin create type am.session_kind as enum ('trial','paid','makeup','group');
exception when duplicate_object then null; end $$;

create table if not exists am.universities (
  id             uuid primary key default gen_random_uuid(),
  slug           text unique not null,
  name           text not null,
  email_domains  text[] not null default '{}',
  course_code_re text not null default '^[A-Z]{2,4}[ -]?[0-9]{3}$',
  theme          jsonb not null default '{}',
  active         boolean not null default true,
  external_ref   text,
  created_at     timestamptz not null default now()
);

create table if not exists am.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  university_id      uuid references am.universities(id),
  role               am.user_role not null default 'student',
  display_name       text,
  verification_level int not null default 0 check (verification_level between 0 and 5),
  verified_email     text,
  phone              text,
  payout_msisdn      text,
  completed_sessions int not null default 0,
  rating             numeric(3,2),
  status             text not null default 'active'
                     check (status in ('active','suspended','banned','deleted')),
  suspended_until    timestamptz,
  trials_used        int not null default 0,
  created_at         timestamptz not null default now()
);
create index if not exists profiles_university_idx on am.profiles(university_id, role);

create table if not exists am.courses (
  id            uuid primary key default gen_random_uuid(),
  university_id uuid not null references am.universities(id) on delete cascade,
  code          text not null,
  title         text not null,
  department    text,
  active        boolean not null default true,
  external_ref  text,
  unique (university_id, code)
);
create index if not exists courses_code_trgm on am.courses using gin (code gin_trgm_ops);

-- A course package: what the student actually buys.
create table if not exists am.course_plans (
  id             uuid primary key default gen_random_uuid(),
  course_id      uuid not null references am.courses(id) on delete cascade,
  mentor_id      uuid not null references am.profiles(id) on delete cascade,
  title          text not null default 'Course package',
  kind           am.session_kind not null default 'paid',
  total_classes  int not null check (total_classes between 1 and 100),
  price          int not null check (price >= 0),           -- BDT, whole taka
  includes       jsonb not null default '{}',               -- recordings, notes, quizzes, question bank...
  group_capacity int,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists am.enrolments (
  id                    uuid primary key default gen_random_uuid(),
  university_id         uuid not null references am.universities(id),
  course_id             uuid not null references am.courses(id),
  plan_id               uuid references am.course_plans(id),
  student_id            uuid not null references am.profiles(id),
  mentor_id             uuid not null references am.profiles(id),
  status                am.enrolment_status not null default 'trial',
  total_classes         int  not null,
  price                 int  not null check (price >= 0),        -- BDT gross for the package
  fee_percent           numeric(5,2) not null,                   -- snapshotted at enrolment
  trial_classes_allowed int  not null default 0,
  trial_classes_used    int  not null default 0,
  classes_delivered     int  not null default 0,
  trial_expires_at      timestamptz,
  completed_at          timestamptz,
  cancelled_at          timestamptz,
  external_ref          text,
  created_at            timestamptz not null default now(),
  constraint trial_used_within_allowance
    check (trial_classes_used <= trial_classes_allowed),
  constraint classes_within_total
    check (classes_delivered <= total_classes + 5)   -- +5 tolerance for make-ups
);
create index if not exists enrolments_student_idx on am.enrolments(student_id, status);
create index if not exists enrolments_mentor_idx  on am.enrolments(mentor_id, status);
create index if not exists enrolments_course_idx  on am.enrolments(course_id, status);

create table if not exists am.sessions (
  id              uuid primary key default gen_random_uuid(),
  enrolment_id    uuid not null references am.enrolments(id) on delete cascade,
  seq             int  not null,
  kind            am.session_kind not null default 'paid',
  state           am.session_state not null default 'scheduled',
  scheduled_start timestamptz,
  scheduled_end   timestamptz,
  started_at      timestamptz,
  ended_at        timestamptz,
  scheduled_min   int not null default 60,
  verified_min    int not null default 0,
  delivered_at    timestamptz,
  confirmed_at    timestamptz,
  dispute_closes_at timestamptz,
  earnings_settled  boolean not null default false,
  meeting_url     text,
  external_ref    text,
  created_at      timestamptz not null default now(),
  unique (enrolment_id, seq)
);
create index if not exists sessions_settle_idx
  on am.sessions(state, earnings_settled, dispute_closes_at);

-- --------------------------------------------------------- admin audit
create table if not exists am.admin_actions (
  id           bigserial primary key,
  actor_id     uuid,
  actor_role   am.user_role,
  action       text not null,
  target_type  text,
  target_id    uuid,
  before_state jsonb,
  after_state  jsonb,
  amount       bigint,
  reason       text,
  ip           inet,
  at           timestamptz not null default now()
);
create index if not exists admin_actions_target_idx on am.admin_actions(target_type, target_id, at desc);
create index if not exists admin_actions_actor_idx  on am.admin_actions(actor_id, at desc);

create or replace function am.log_admin(
  p_action text, p_target_type text, p_target_id uuid,
  p_before jsonb default null, p_after jsonb default null,
  p_amount bigint default null, p_reason text default null, p_actor uuid default null
) returns bigint language sql as $$
  insert into am.admin_actions(actor_id, actor_role, action, target_type, target_id,
                               before_state, after_state, amount, reason)
  values (coalesce(p_actor, auth.uid()),
          (select role from am.profiles where id = coalesce(p_actor, auth.uid())),
          p_action, p_target_type, p_target_id, p_before, p_after, p_amount, p_reason)
  returning id
$$;
