-- =====================================================================
-- 011 · PROFILE STATS
-- Everything the Profile and Activity tabs read. Views, so they are
-- always current — no rollup job to fall behind.
-- =====================================================================

-- =============================================== TUTOR / MENTOR STATS
create or replace view public.v_tutor_stats as
select
  tp.user_id                                           as user_id,
  coalesce(tp.display_name, p.full_name)               as display_name,
  tp.university_id,
  tp.bio,
  tp.is_active,

  -- how many students
  (select count(distinct e.student_id) from public.enrollments e
     join public.offerings o on o.id = e.offering_id
    where o.tutor_id = tp.user_id)                     as students_total,
  (select count(distinct e.student_id) from public.enrollments e
     join public.offerings o on o.id = e.offering_id
    where o.tutor_id = tp.user_id and e.status in ('trial','active'))
                                                       as students_active,
  (select count(*) from (
      select e.student_id from public.enrollments e
        join public.offerings o on o.id = e.offering_id
       where o.tutor_id = tp.user_id
       group by e.student_id having count(*) > 1) q)   as students_returning,

  -- teaching volume
  (select count(*) from public.session_attendance sa
     where sa.user_id = tp.user_id and sa.role = 'tutor' and sa.verified)
                                                       as classes_taught,
  (select coalesce(sum(sa.active_seconds),0)/3600 from public.session_attendance sa
     where sa.user_id = tp.user_id and sa.role = 'tutor')
                                                       as hours_taught,
  (select count(*) from public.offerings o
     where o.tutor_id = tp.user_id and o.status = 'published')
                                                       as offerings_live,

  -- quality
  tp.rating_public                                     as rating,
  tp.rating_count                                      as rating_count,
  (select count(*) from public.reviews r where r.tutor_id = tp.user_id)
                                                       as reviews_total,
  (select count(*) from public.enrollments e
     join public.offerings o on o.id = e.offering_id
    where o.tutor_id = tp.user_id and e.status = 'completed')
                                                       as courses_completed,
  (select round(100.0 * count(*) filter (where e.status='completed')
                 / nullif(count(*) filter (where e.status in ('completed','cancelled')),0), 1)
     from public.enrollments e join public.offerings o on o.id = e.offering_id
    where o.tutor_id = tp.user_id)                     as completion_rate,

  -- responsiveness
  (select count(*) from public.questions q
     where q.tutor_id = tp.user_id and q.answered_at is not null)
                                                       as questions_answered,
  (select round(avg(extract(epoch from (q.answered_at - q.created_at))/3600)::numeric, 1)
     from public.questions q
    where q.tutor_id = tp.user_id and q.answered_at is not null)
                                                       as avg_response_hours,

  public.study_streak(tp.user_id)                      as streak_days,
  tp.created_at                                        as joined_at
from public.tutor_profiles tp
join public.profiles p on p.id = tp.user_id;

-- =================================================== STUDENT STATS
create or replace view public.v_student_stats as
select
  p.id                                                 as user_id,
  p.full_name                                          as display_name,
  p.university_id,

  -- time
  (select coalesce(sum(d.minutes),0) from public.study_time_daily d
     where d.user_id = p.id)                           as minutes_studied,
  (select coalesce(round(sum(d.minutes)/60.0, 1),0) from public.study_time_daily d
     where d.user_id = p.id)                           as hours_studied,
  (select coalesce(sum(d.minutes),0) from public.study_time_daily d
     where d.user_id = p.id and d.day >= current_date - 6)
                                                       as minutes_this_week,
  (select coalesce(round(avg(d.minutes))::int,0) from public.study_time_daily d
     where d.user_id = p.id and d.minutes > 0)         as avg_minutes_per_active_day,
  public.study_streak(p.id)                            as streak_days,
  (select count(*) from public.study_time_daily d
     where d.user_id = p.id and d.minutes > 0)         as active_days,

  -- attendance
  (select count(*) from public.session_attendance sa
     where sa.user_id = p.id and sa.role='student' and sa.verified)
                                                       as classes_attended,
  (select count(*) from public.session_attendance sa
     where sa.user_id = p.id and sa.role='student' and not sa.verified)
                                                       as classes_partial,
  (select round(100.0 * count(*) filter (where sa.verified) / nullif(count(*),0), 1)
     from public.session_attendance sa
    where sa.user_id = p.id and sa.role='student')     as attendance_rate,

  -- courses
  (select count(*) from public.enrollments e where e.student_id = p.id)
                                                       as courses_enrolled,
  (select count(*) from public.enrollments e
     where e.student_id = p.id and e.status in ('trial','active'))
                                                       as courses_active,
  (select count(*) from public.enrollments e
     where e.student_id = p.id and e.status = 'completed')
                                                       as courses_completed,
  (select count(distinct o.tutor_id) from public.enrollments e
     join public.offerings o on o.id = e.offering_id
    where e.student_id = p.id)                         as mentors_worked_with,

  -- marks
  (select count(*) from public.assessment_results r where r.user_id = p.id)
                                                       as quizzes_taken,
  (select round(avg(r.percent),1) from public.assessment_results r
     where r.user_id = p.id)                           as avg_mark,
  (select max(r.percent) from public.assessment_results r where r.user_id = p.id)
                                                       as best_mark,
  (select round(avg(r.percent),1) from public.assessment_results r
     where r.user_id = p.id and r.submitted_at >= now() - interval '30 days')
                                                       as avg_mark_30d,
  (select count(*) from public.assessment_results r
     where r.user_id = p.id and r.percent >= 80)       as quizzes_passed,

  -- participation
  (select count(*) from public.questions q where q.student_id = p.id)
                                                       as questions_asked,
  (select count(*) from public.reviews r where r.student_id = p.id)
                                                       as reviews_left,
  p.created_at                                         as joined_at
from public.profiles p;

-- ================================ one call for a profile page header
create or replace function public.profile_stats(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_role public.app_role; v jsonb; t jsonb;
begin
  select role into v_role from public.profiles where id = p_user;
  if v_role is null then return null; end if;

  select to_jsonb(s) into v from public.v_student_stats s where s.user_id = p_user;

  if exists (select 1 from public.tutor_profiles where user_id = p_user) then
    select to_jsonb(s) into t from public.v_tutor_stats s where s.user_id = p_user;
    v := jsonb_build_object('role', v_role, 'student', v, 'tutor', t);
  else
    v := jsonb_build_object('role', v_role, 'student', v, 'tutor', null);
  end if;
  return v;
end $$;

-- ======================================= activity feed for one user
create or replace function public.user_activity(
  p_user uuid, p_kinds text[] default null, p_limit int default 40, p_before timestamptz default null
) returns table (
  id bigint, kind text, title text, detail text, value_num numeric,
  course_code text, offering_id uuid, actor_name text, actor_id uuid, at timestamptz
) language sql stable security definer set search_path = public as $$
  select a.id, a.kind::text, a.title, a.detail, a.value_num,
         c.code, a.offering_id, ap.full_name, a.actor_id, a.at
    from public.activity_events a
    left join public.courses  c  on c.id  = a.course_id
    left join public.profiles ap on ap.id = a.actor_id
   where a.user_id = p_user
     and (p_kinds is null or a.kind::text = any(p_kinds))
     and (p_before is null or a.at < p_before)
   order by a.at desc
   limit greatest(p_limit, 1);
$$;

-- ============================ 12-week study chart for the profile page
create or replace function public.study_chart(p_user uuid, p_weeks int default 12)
returns table (week_start date, minutes int, sessions int)
language sql stable as $$
  select date_trunc('week', d.day)::date,
         sum(d.minutes)::int, sum(d.sessions)::int
    from public.study_time_daily d
   where d.user_id = p_user
     and d.day >= date_trunc('week', current_date) - (p_weeks - 1) * interval '1 week'
   group by 1 order by 1;
$$;

-- ===================================================== heatmap (year)
create or replace function public.study_heatmap(p_user uuid)
returns table (day date, minutes int)
language sql stable as $$
  select d.day, d.minutes from public.study_time_daily d
   where d.user_id = p_user and d.day >= current_date - interval '365 days'
   order by d.day;
$$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.session_attendance  enable row level security;
alter table public.study_time_daily    enable row level security;
alter table public.assessments         enable row level security;
alter table public.assessment_results  enable row level security;
alter table public.activity_events     enable row level security;
alter table public.universities        enable row level security;
alter table public.courses             enable row level security;

create or replace function public.is_staff(p_user uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                  where id = coalesce(p_user, auth.uid())
                    and role in ('admin','owner') and not is_banned)
$$;

do $$ begin
  -- your own rows, always
  execute $p$ drop policy if exists attendance_own on public.session_attendance $p$;
  execute $p$ create policy attendance_own on public.session_attendance
             for select using (user_id = auth.uid() or public.is_staff()) $p$;

  execute $p$ drop policy if exists study_own on public.study_time_daily $p$;
  execute $p$ create policy study_own on public.study_time_daily
             for select using (user_id = auth.uid() or public.is_staff()) $p$;

  execute $p$ drop policy if exists results_own on public.assessment_results $p$;
  execute $p$ create policy results_own on public.assessment_results
             for select using (user_id = auth.uid() or public.is_staff()) $p$;

  -- a tutor may see the attendance and marks of students enrolled with them
  execute $p$ drop policy if exists attendance_tutor on public.session_attendance $p$;
  execute $p$ create policy attendance_tutor on public.session_attendance
             for select using (exists (
               select 1 from public.class_sessions cs
                 join public.offerings o on o.id = cs.offering_id
                where cs.id = session_attendance.session_id and o.tutor_id = auth.uid())) $p$;

  execute $p$ drop policy if exists results_tutor on public.assessment_results $p$;
  execute $p$ create policy results_tutor on public.assessment_results
             for select using (exists (
               select 1 from public.assessments a
                 join public.offerings o on o.id = a.offering_id
                where a.id = assessment_results.assessment_id and o.tutor_id = auth.uid())) $p$;

  -- activity: your own, plus anything marked public
  execute $p$ drop policy if exists activity_read on public.activity_events $p$;
  execute $p$ create policy activity_read on public.activity_events
             for select using (user_id = auth.uid() or is_public or public.is_staff()) $p$;

  execute $p$ drop policy if exists assessments_read on public.assessments $p$;
  execute $p$ create policy assessments_read on public.assessments
             for select using (is_published or created_by = auth.uid() or public.is_staff()) $p$;

  execute $p$ drop policy if exists uni_read on public.universities $p$;
  execute $p$ create policy uni_read on public.universities for select using (is_active) $p$;
  execute $p$ drop policy if exists courses_read on public.courses $p$;
  execute $p$ create policy courses_read on public.courses for select using (is_active) $p$;
end $$;

-- writes go through the security-definer functions above, never directly.
-- Guarded so this file also runs on a plain Postgres without Supabase roles.
do $$
declare fn text;
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise notice 'role "authenticated" not present - skipping grants (expected outside Supabase)';
    return;
  end if;
  foreach fn in array array[
    'public.record_heartbeat(uuid,uuid,int)',
    'public.profile_stats(uuid)',
    'public.user_activity(uuid,text[],int,timestamptz)',
    'public.study_chart(uuid,int)',
    'public.study_heatmap(uuid)',
    'public.weak_concepts(uuid,int)',
    'public.study_streak(uuid)'
  ] loop
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;
