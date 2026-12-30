-- Amusing Mentor: class-by-class tutor pay, reserve, withdrawals, refunds,
-- campus community, tutor offers, campus email check and account hardening.
-- Paste the whole file into Supabase > SQL Editor > Run. See docs/INSTALL.md.
-- It is one transaction: if anything does not fit your database, nothing is changed.
begin;

-- ------------------------------------------------------------ safety check
do $$
declare need text[] := array[
  'profiles.id','profiles.email','profiles.full_name','profiles.role','profiles.university_id','profiles.is_banned',
  'universities.id','universities.email_domains','universities.short_name','courses.id','courses.code','courses.title','courses.university_id',
  'tutor_profiles.user_id','tutor_profiles.display_name','tutor_profiles.is_active','tutor_profiles.rating_public','tutor_profiles.rating_count',
  'offerings.id','offerings.tutor_id','offerings.course_id','offerings.price_bdt','offerings.status',
  'enrollments.id','enrollments.student_id','enrollments.offering_id','enrollments.status','enrollments.trial_ends_at','enrollments.trial_started_at',
  'payments.id','payments.enrollment_id','payments.trx_id','class_sessions.id','class_sessions.offering_id','class_sessions.starts_at','class_sessions.ends_at',
  'class_sessions.topic','class_sessions.cancelled','class_sessions.meeting_url','class_sessions.recording_url',
  'course_requests.id','course_requests.student_id','course_requests.university_id','course_requests.course_id','course_requests.title','course_requests.status',
  'notifications.user_id','notifications.title','notifications.body','notifications.link','staff_members.user_id','staff_members.permissions','staff_members.active'];
  bad text; v text; ty oid;
begin
  select string_agg(n, ', ') into bad from unnest(need) n where not exists (
    select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = split_part(n,'.',1) and c.column_name = split_part(n,'.',2));
  if bad is not null then raise exception 'STOPPED, nothing changed. Your database is missing: %', bad; end if;
  if to_regprocedure('public.enroll_in_offering(uuid)') is null then raise exception 'STOPPED, nothing changed. Function enroll_in_offering(uuid) is missing.'; end if;
  select atttypid into ty from pg_attribute where attrelid = 'public.enrollments'::regclass and attname = 'status';
  if exists (select 1 from pg_type where oid = ty and typtype = 'e') then
    foreach v in array array['trial','pending_payment','active'] loop
      if not exists (select 1 from pg_enum where enumtypid = ty and enumlabel = v) then raise exception 'STOPPED, nothing changed. Course status "%" is missing.', v; end if;
    end loop;
  end if;
end $$;

-- ------------------------------------------------------------------ settings
create table if not exists public.money_settings (
  id boolean primary key default true check (id),
  fee_percent numeric(5,2) not null default 10 check (fee_percent between 0 and 50),
  reserve_percent numeric(5,2) not null default 20 check (reserve_percent between 0 and 50),
  clear_hours int not null default 24 check (clear_hours between 1 and 168),
  reserve_days int not null default 7 check (reserve_days between 0 and 60),
  min_withdraw numeric(12,2) not null default 500 check (min_withdraw >= 0),
  payout_change_hold_hours int not null default 24 check (payout_change_hold_hours between 0 and 168),
  two_person_payout boolean not null default false,
  credit_enabled boolean not null default false
);
insert into public.money_settings default values on conflict do nothing;
-- Start with the commission the site already shows, when that function exists.
do $$ begin
  if to_regprocedure('public.platform_fee_percent()') is not null then
    execute 'update public.money_settings set fee_percent = public.platform_fee_percent()::numeric';
  end if;
end $$;

create table if not exists public.money_audit (
  id bigint generated always as identity primary key,
  actor uuid, action text not null, ref uuid, detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------- helpers
create or replace function public.am_uid() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Please log in first.'; end if;
  if exists (select 1 from public.profiles p where p.id = u and p.is_banned) then
    raise exception 'This account is suspended.';
  end if;
  return u;
end $$;

create or replace function public.am_admin() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  if not exists (select 1 from public.profiles p where p.id = u and p.role::text = 'admin') then
    raise exception 'Only an admin can do this.';
  end if;
  return u;
end $$;

create or replace function public.am_staff(p_perm text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  if not exists (select 1 from public.profiles p where p.id = u and p.role::text = 'admin')
     and not exists (select 1 from public.staff_members s where s.user_id = u and s.active and to_jsonb(s.permissions) ? p_perm) then
    raise exception 'Your staff account cannot do this.'; end if;
  return u;
end $$;

create or replace function public.am_log(p_actor uuid, p_action text, p_ref uuid, p_detail jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.money_audit(actor, action, ref, detail) values (p_actor, p_action, p_ref, coalesce(p_detail,'{}'));
$$;

create or replace function public.am_text(p text, p_min int, p_max int) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare t text := btrim(coalesce(p,'')); d text;
begin
  if length(t) < p_min or length(t) > p_max then
    raise exception 'Write between % and % characters.', p_min, p_max;
  end if;
  d := regexp_replace(translate(t, '০১২৩৪৫৬৭৮৯', '0123456789'), '[\s().+-]', '', 'g');
  if d ~ '(880|0)1[3-9][0-9]{8}' or t ~* '[a-z0-9._%+-]+\s*@\s*[a-z0-9.-]+\.[a-z]{2,}'
     or t ~* '(https?://|www\.|wa\.me|t\.me|fb\.com|facebook\.com|instagram\.com|discord\.gg|whats\s*app|telegram)' then
    raise exception 'Keep phone numbers, emails and outside links out of posts.';
  end if;
  return t;
end $$;

create or replace function public.am_name(p_id uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(split_part(btrim(p.full_name),' ',1),''),'Student')
    || case when position(' ' in btrim(p.full_name)) > 0
       then ' ' || left(regexp_replace(btrim(p.full_name),'^.*\s',''),1) || '.' else '' end
  from public.profiles p where p.id = p_id;
$$;

-- -------------------------------------------------------------- course money
alter table public.offerings
  add column if not exists paid_classes int check (paid_classes between 1 and 200),
  add column if not exists kind text check (kind in ('full','topic')),
  add column if not exists topic text,
  add column if not exists services text[] check (services <@ array['theory','lab','assignment','project']),
  add column if not exists display_title text,
  add column if not exists trial_classes int check (trial_classes between 0 and 3),
  add column if not exists split_payment boolean not null default false;

-- price: full price. paid: money received. covered: how many classes that money pays for.
create table if not exists public.money_plans (
  enrollment_id uuid primary key references public.enrollments(id),
  student_id uuid not null, tutor_id uuid not null, offering_id uuid not null,
  price numeric(12,2) not null check (price > 0), paid numeric(12,2) not null check (paid > 0 and paid <= price),
  classes int not null check (classes > 0), covered int not null check (covered between 1 and classes),
  fee_percent numeric(5,2) not null, reserve_percent numeric(5,2) not null,
  stopped_at timestamptz, created_at timestamptz not null default now()
);

create table if not exists public.course_payments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id), student_id uuid not null,
  amount numeric(12,2) not null check (amount > 0), classes int not null check (classes > 0),
  trx_id text not null unique, sender text not null,
  status text not null default 'submitted' check (status in ('submitted','confirmed','rejected')),
  note text, reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz not null default now()
);
create unique index if not exists course_payments_one_open on public.course_payments(enrollment_id) where status = 'submitted';

-- What a student must pay next: the full price, or one of two halves.
create or replace function public.am_due(p_enrollment uuid, out amount numeric, out classes int, out full_amount numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o record; m public.money_plans;
begin
  select f.price_bdt, f.paid_classes, f.split_payment into o from public.enrollments e join public.offerings f on f.id = e.offering_id where e.id = p_enrollment;
  select * into m from public.money_plans where enrollment_id = p_enrollment;
  if o.paid_classes is null then return; end if;
  if m.enrollment_id is not null then
    if m.stopped_at is null and m.covered < m.classes then amount := m.price - m.paid; classes := m.classes - m.covered; end if;
    return;
  end if;
  full_amount := o.price_bdt;
  if o.split_payment and o.paid_classes > 1 then
    classes := ceil(o.paid_classes / 2.0); amount := round(o.price_bdt::numeric * classes / o.paid_classes, 2);
  else classes := o.paid_classes; amount := o.price_bdt; end if;
end $$;

create or replace function public.am_apply_payment(p_enrollment uuid, p_amount numeric, p_classes int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare e record; s public.money_settings; m public.money_plans;
begin
  select en.id, en.student_id, o.id as oid, o.tutor_id, o.price_bdt, o.paid_classes into e
    from public.enrollments en join public.offerings o on o.id = en.offering_id where en.id = p_enrollment for update of en;
  select * into m from public.money_plans where enrollment_id = p_enrollment for update;
  select * into s from public.money_settings;
  if m.enrollment_id is null then
    insert into public.money_plans(enrollment_id, student_id, tutor_id, offering_id, price, paid, classes, covered, fee_percent, reserve_percent)
      values (e.id, e.student_id, e.tutor_id, e.oid, e.price_bdt, p_amount, e.paid_classes, p_classes, s.fee_percent, s.reserve_percent);
  elsif m.stopped_at is not null then raise exception 'This course was stopped. Refund this payment by hand.';
  else update public.money_plans set paid = paid + p_amount, covered = covered + p_classes where enrollment_id = p_enrollment; end if;
  update public.enrollments set status = 'active' where id = p_enrollment;
end $$;

create or replace function public.submit_course_payment(p_enrollment uuid, p_full boolean, p_trx text, p_sender text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); d record; t text := upper(btrim(coalesce(p_trx,''))); a numeric; c int; oc int;
begin
  if not exists (select 1 from public.enrollments e where e.id = p_enrollment and e.student_id = u and e.status::text in ('trial','pending_payment','active')) then raise exception 'Course not found.'; end if;
  if t !~ '^[A-Z0-9]{8,12}$' then raise exception 'Enter the TrxID from your bKash message.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_enrollment::text, 2));
  select * into d from public.am_due(p_enrollment);
  if d.amount is null then raise exception 'There is nothing to pay for this course.'; end if;
  a := d.amount; c := d.classes;
  if p_full and d.full_amount is not null then
    select f.paid_classes into oc from public.enrollments e join public.offerings f on f.id = e.offering_id where e.id = p_enrollment;
    a := d.full_amount; c := oc;
  end if;
  if exists (select 1 from public.course_payments where enrollment_id = p_enrollment and status = 'submitted') then raise exception 'Your last payment is still being checked.'; end if;
  if (select count(*) from public.course_payments where student_id = u and created_at > now() - interval '1 day') >= 5 then raise exception 'Too many attempts today. Please use the help desk.'; end if;
  if exists (select 1 from public.course_payments where trx_id = t) or exists (select 1 from public.payments where upper(trx_id) = t) then raise exception 'This TrxID was already used.'; end if;
  insert into public.course_payments(enrollment_id, student_id, amount, classes, trx_id, sender) values (p_enrollment, u, a, c, t, public.am_bkash(p_sender));
end $$;

create or replace function public.course_payment_queue() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.am_staff('payments.verify');
  return coalesce((select jsonb_agg(x) from (select p.id, p.amount, p.trx_id, p.sender, p.classes, p.created_at, c.code, public.am_name(p.student_id) as student, o.paid_classes
    from public.course_payments p join public.enrollments e on e.id = p.enrollment_id join public.offerings o on o.id = e.offering_id join public.courses c on c.id = o.course_id
    where p.status = 'submitted' order by p.created_at) x),'[]');
end $$;

create or replace function public.review_course_payment(p_id uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_staff('payments.verify'); p public.course_payments;
begin
  if not p_ok and length(btrim(coalesce(p_note,''))) < 5 then raise exception 'Write a short reason.'; end if;
  update public.course_payments set status = case when p_ok then 'confirmed' else 'rejected' end, note = left(p_note,300), reviewed_by = a, reviewed_at = now()
    where id = p_id and status = 'submitted' returning * into p;
  if p.id is null then raise exception 'This payment was already handled.'; end if;
  if p.student_id = a then raise exception 'You cannot confirm your own payment.'; end if;
  if p_ok then perform public.am_apply_payment(p.enrollment_id, p.amount, p.classes); end if;
  perform public.am_log(a, case when p_ok then 'payment_confirmed' else 'payment_rejected' end, p.id, jsonb_build_object('amount', p.amount));
  insert into public.notifications(user_id, title, body, link) values (p.student_id, case when p_ok then 'Payment confirmed' else 'Payment not confirmed' end,
    case when p_ok then 'Your classes are open.' else p_note end, '#/dashboard');
end $$;

create table if not exists public.class_earnings (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.money_plans(enrollment_id),
  session_id uuid not null references public.class_sessions(id),
  tutor_id uuid not null, student_id uuid not null,
  gross numeric(12,2) not null check (gross >= 0),
  done_percent int not null default 100 check (done_percent between 0 and 100),
  net numeric(12,2) not null, reserve numeric(12,2) not null,
  reserve_taken numeric(12,2) not null default 0,
  status text not null default 'ok' check (status in ('ok','problem','decided')),
  feedback boolean, problem text,
  clears_at timestamptz not null, created_at timestamptz not null default now(),
  unique (enrollment_id, session_id),
  check (reserve_taken between 0 and reserve and reserve <= net and net <= gross)
);
create index if not exists class_earnings_tutor on public.class_earnings(tutor_id);
create index if not exists class_earnings_student on public.class_earnings(student_id);

-- New courses never use the old one-time payment.
create or replace function public.am_payment_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.enrollments e join public.offerings o on o.id = e.offering_id where e.id = new.enrollment_id and o.paid_classes is not null) then
    raise exception 'This course is paid class by class. Please refresh the page.'; end if;
  return new;
end $$;
drop trigger if exists am_payment_guard on public.payments;
create trigger am_payment_guard before insert or update on public.payments for each row execute function public.am_payment_guard();

create or replace function public.am_offering_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.kind is not null then
    if new.kind is null or new.paid_classes is null or new.trial_classes is null or coalesce(array_length(new.services,1),0) = 0 then
      raise exception 'Fill in the services, number of classes and free trial. Refresh the page if you do not see them.'; end if;
    if not (new.price_bdt >= 1) then raise exception 'Enter a price of at least Tk 1.'; end if;
    if new.kind = 'full' and new.trial_classes < 1 then raise exception 'A full course needs a free trial of 1 to 3 classes.'; end if;
    if new.kind = 'topic' then
      new.topic := public.am_text(new.topic, 3, 120); new.split_payment := false;
    else new.topic := null; end if;
    if new.display_title is not null then new.display_title := public.am_text(new.display_title, 3, 120); end if;
  end if;
  if tg_op = 'UPDATE' and (new.paid_classes, new.price_bdt, new.split_payment, new.course_id, new.tutor_id, new.kind) is distinct from (old.paid_classes, old.price_bdt, old.split_payment, old.course_id, old.tutor_id, old.kind)
     and exists (select 1 from public.enrollments e where e.offering_id = new.id) then
    raise exception 'Students have already joined, so the price and number of classes are fixed.'; end if;
  return new;
end $$;
drop trigger if exists am_offering_guard on public.offerings;
create trigger am_offering_guard before insert or update on public.offerings for each row execute function public.am_offering_guard();

create or replace function public.mark_class_delivered(p_session uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); s record; m public.money_plans; n int; g numeric; nt numeric; c int := 0; st public.money_settings;
begin
  select cs.id, cs.ends_at, cs.starts_at, cs.cancelled, o.id as oid, o.tutor_id into s
    from public.class_sessions cs join public.offerings o on o.id = cs.offering_id where cs.id = p_session;
  if s.id is null or s.tutor_id <> u then raise exception 'Class not found.'; end if;
  if s.cancelled then raise exception 'This class was cancelled.'; end if;
  if s.ends_at > now() then raise exception 'You can mark a class after it ends.'; end if;
  select * into st from public.money_settings;
  for m in select * from public.money_plans where offering_id = s.oid and stopped_at is null
           and created_at <= s.starts_at order by enrollment_id for update loop
    if exists (select 1 from public.class_earnings where enrollment_id = m.enrollment_id and session_id = s.id) then continue; end if;
    select count(*) into n from public.class_earnings where enrollment_id = m.enrollment_id;
    if n >= m.covered then continue; end if;
    g := round(m.price / m.classes, 2);
    if n = m.covered - 1 then
      select m.paid - coalesce(sum(gross),0) into g from public.class_earnings where enrollment_id = m.enrollment_id;
    end if;
    nt := round(g * (100 - m.fee_percent) / 100, 2);
    insert into public.class_earnings(enrollment_id, session_id, tutor_id, student_id, gross, net, reserve, clears_at)
      values (m.enrollment_id, s.id, m.tutor_id, m.student_id, g, nt, round(nt * m.reserve_percent / 100, 2), now() + make_interval(hours => st.clear_hours));
    insert into public.notifications(user_id, title, body, link)
      values (m.student_id, 'How was your class?', 'You have ' || st.clear_hours || ' hours to report a problem.', '#/dashboard');
    if n = m.covered - 1 and m.covered < m.classes then
      update public.enrollments set status = 'pending_payment' where id = m.enrollment_id;
      insert into public.notifications(user_id, title, body, link)
        values (m.student_id, 'Second payment due', 'Pay the second half to open the remaining classes.', '#/dashboard');
    end if;
    c := c + 1;
  end loop;
  return c;
end $$;

create or replace function public.class_feedback(p_earning uuid, p_ok boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); e public.class_earnings; r text;
begin
  select * into e from public.class_earnings where id = p_earning and student_id = u for update;
  if e.id is null then raise exception 'Class not found.'; end if;
  if e.status <> 'ok' or e.clears_at <= now() then raise exception 'The time to answer has ended. Please use the help desk.'; end if;
  if p_ok then update public.class_earnings set feedback = true where id = e.id; return; end if;
  r := btrim(coalesce(p_reason,''));
  if length(r) < 10 then raise exception 'Describe the problem in at least 10 characters.'; end if;
  update public.class_earnings set feedback = false, status = 'problem', problem = left(r,1000) where id = e.id;
end $$;

-- ------------------------------------------------------------------- refunds
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.money_plans(enrollment_id),
  student_id uuid not null, amount numeric(12,2) not null check (amount > 0),
  source text not null check (source in ('untaught','class','reserve')),
  choice text check (choice in ('credit','bkash')), bkash_number text,
  status text not null default 'waiting_choice' check (status in ('waiting_choice','requested','paid','credited')),
  payout_trx text unique, paid_by uuid, paid_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.am_make_refund(m public.money_plans, p_amount numeric, p_source text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_amount <= 0 then return; end if;
  insert into public.refunds(enrollment_id, student_id, amount, source) values (m.enrollment_id, m.student_id, p_amount, p_source);
  insert into public.notifications(user_id, title, body, link)
    values (m.student_id, 'You have a refund', 'Choose how to receive Tk ' || p_amount || '.', '#/dashboard');
end $$;

-- Staff decide how much of a reported class was properly done (0 to 100).
create or replace function public.decide_class_problem(p_earning uuid, p_percent int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); e public.class_earnings; m public.money_plans; nt numeric;
begin
  if p_percent is null or p_percent not between 0 and 100 then raise exception 'Choose 0 to 100 percent.'; end if;
  select * into e from public.class_earnings where id = p_earning for update;
  if e.id is null or e.status <> 'problem' then raise exception 'This class has no open problem.'; end if;
  select * into m from public.money_plans where enrollment_id = e.enrollment_id;
  nt := round(e.net * p_percent / 100, 2);
  update public.class_earnings set status = 'decided', done_percent = p_percent, net = nt,
    reserve = round(nt * m.reserve_percent / 100, 2), clears_at = now() where id = e.id;
  perform public.am_make_refund(m, round(e.gross * (100 - p_percent) / 100, 2), 'class');
  perform public.am_log(a, 'class_decided', e.id, jsonb_build_object('percent', p_percent));
end $$;

-- Staff stop a failed course: every class not yet taught is refunded in full.
create or replace function public.stop_course(p_enrollment uuid, p_reason text) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); m public.money_plans; amt numeric;
begin
  if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Write a short reason.'; end if;
  select * into m from public.money_plans where enrollment_id = p_enrollment for update;
  if m.enrollment_id is null then raise exception 'No paid course found.'; end if;
  if m.stopped_at is not null then raise exception 'This course is already stopped.'; end if;
  select m.paid - coalesce(sum(gross),0) into amt from public.class_earnings where enrollment_id = p_enrollment;
  update public.money_plans set stopped_at = now() where enrollment_id = p_enrollment;
  update public.course_payments set status = 'rejected', note = 'The course was stopped.' where enrollment_id = p_enrollment and status = 'submitted';
  begin update public.enrollments set status = 'cancelled' where id = p_enrollment;
  exception when invalid_text_representation or check_violation then update public.enrollments set status = 'pending_payment' where id = p_enrollment; end;
  perform public.am_make_refund(m, amt, 'untaught');
  perform public.am_log(a, 'course_stopped', p_enrollment, jsonb_build_object('refund', amt, 'reason', left(p_reason,500)));
  return amt;
end $$;

-- True once the reserve of a course is free for the tutor.
create or replace function public.am_reserve_free(p_enrollment uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (m.stopped_at is not null or count(e.id) >= m.classes)
     and coalesce(bool_and(e.status <> 'problem'), true)
     and coalesce(greatest(max(e.clears_at), m.stopped_at), now()) + make_interval(days => (select reserve_days from public.money_settings)) <= now()
  from public.money_plans m left join public.class_earnings e on e.enrollment_id = m.enrollment_id
  where m.enrollment_id = p_enrollment group by m.enrollment_id, m.stopped_at, m.classes;
$$;

-- A late, upheld complaint about a cleared class can use only that course's reserve.
create or replace function public.refund_from_reserve(p_enrollment uuid, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); m public.money_plans; e record; want numeric := round(p_amount,2); part numeric; have numeric;
begin
  if want is null or want <= 0 then raise exception 'Enter an amount.'; end if;
  if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Write a short reason.'; end if;
  select * into m from public.money_plans where enrollment_id = p_enrollment for update;
  if m.enrollment_id is null then raise exception 'No paid course found.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(m.tutor_id::text, 0));
  if public.am_reserve_free(p_enrollment) then raise exception 'The reserve was already released to the tutor.'; end if;
  select coalesce(sum(reserve - reserve_taken),0) into have from public.class_earnings
    where enrollment_id = p_enrollment and status <> 'problem' and clears_at <= now();
  if want > have then raise exception 'Only Tk % is left in reserve for this course.', have; end if;
  part := want;
  for e in select id, reserve - reserve_taken as free from public.class_earnings
           where enrollment_id = p_enrollment and status <> 'problem' and clears_at <= now()
           order by created_at desc for update loop
    exit when part <= 0;
    update public.class_earnings set reserve_taken = reserve_taken + least(part, e.free) where id = e.id;
    part := part - least(part, e.free);
  end loop;
  perform public.am_make_refund(m, want, 'reserve');
  perform public.am_log(a, 'reserve_refund', p_enrollment, jsonb_build_object('amount', want, 'reason', left(p_reason,500)));
end $$;

create or replace function public.am_bkash(p text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare t text := regexp_replace(coalesce(p,''), '[\s-]', '', 'g');
begin
  t := regexp_replace(t, '^\+?88', '');
  if t !~ '^01[3-9][0-9]{8}$' then raise exception 'Enter a valid 11-digit bKash number.'; end if;
  return t;
end $$;

create or replace function public.choose_refund(p_refund uuid, p_choice text, p_number text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); r public.refunds;
begin
  select * into r from public.refunds where id = p_refund and student_id = u for update;
  if r.id is null then raise exception 'Refund not found.'; end if;
  if r.status <> 'waiting_choice' then raise exception 'You already chose for this refund.'; end if;
  if p_choice = 'credit' then
    if not (select credit_enabled from public.money_settings) then raise exception 'Course credit is not available yet.'; end if;
    update public.refunds set choice = 'credit', status = 'credited' where id = r.id;
  elsif p_choice = 'bkash' then
    update public.refunds set choice = 'bkash', bkash_number = public.am_bkash(p_number), status = 'requested' where id = r.id;
  else raise exception 'Choose course credit or bKash.'; end if;
end $$;

create table if not exists public.credit_uses (
  id uuid primary key default gen_random_uuid(), student_id uuid not null, enrollment_id uuid not null,
  amount numeric(12,2) not null check (amount > 0), created_at timestamptz not null default now()
);
create or replace function public.am_credit(p_student uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select sum(amount) from public.refunds where student_id = p_student and status = 'credited'),0)
       - coalesce((select sum(amount) from public.credit_uses where student_id = p_student),0);
$$;
create or replace function public.pay_with_credit(p_enrollment uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); d record;
begin
  if not (select credit_enabled from public.money_settings) then raise exception 'Course credit is not available yet.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 3));
  if not exists (select 1 from public.enrollments e where e.id = p_enrollment and e.student_id = u and e.status::text in ('trial','pending_payment','active')) then raise exception 'Course not found.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_enrollment::text, 2));
  if exists (select 1 from public.course_payments where enrollment_id = p_enrollment and status = 'submitted') then raise exception 'Your last payment is still being checked.'; end if;
  select * into d from public.am_due(p_enrollment);
  if d.amount is null then raise exception 'There is nothing to pay for this course.'; end if;
  if public.am_credit(u) < d.amount then raise exception 'Your credit does not cover Tk %.', d.amount; end if;
  insert into public.credit_uses(student_id, enrollment_id, amount) values (u, p_enrollment, d.amount);
  perform public.am_apply_payment(p_enrollment, d.amount, d.classes);
end $$;

create or replace function public.pay_refund(p_refund uuid, p_trx text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); t text := upper(btrim(coalesce(p_trx,'')));
begin
  if t !~ '^[A-Z0-9]{8,12}$' then raise exception 'Enter the bKash TrxID.'; end if;
  update public.refunds set status = 'paid', payout_trx = t, paid_by = a, paid_at = now() where id = p_refund and status = 'requested';
  if not found then raise exception 'This refund is not waiting for payment.'; end if;
  perform public.am_log(a, 'refund_paid', p_refund, jsonb_build_object('trx', t));
end $$;

-- --------------------------------------------------------------- withdrawals
create table if not exists public.payout_accounts (
  tutor_id uuid primary key references public.profiles(id),
  number text not null, changed_at timestamptz not null default now()
);
create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount > 0), number text not null,
  status text not null default 'requested' check (status in ('requested','approved','paid','rejected')),
  approved_by uuid, paid_by uuid, payout_trx text unique, note text,
  created_at timestamptz not null default now(), paid_at timestamptz
);
create unique index if not exists withdrawals_one_open on public.withdrawals(tutor_id) where status in ('requested','approved');

create or replace function public.am_balance(p_tutor uuid,
  out waiting numeric, out frozen numeric, out reserve numeric, out requested numeric, out withdrawn numeric, out available numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cleared numeric; freed numeric;
begin
  select coalesce(sum(net) filter (where status <> 'problem' and clears_at > now()),0),
         coalesce(sum(net) filter (where status = 'problem'),0),
         coalesce(sum(net - e.reserve) filter (where status <> 'problem' and clears_at <= now()),0),
         coalesce(sum(e.reserve - e.reserve_taken) filter (where status <> 'problem' and clears_at <= now() and not public.am_reserve_free(enrollment_id)),0),
         coalesce(sum(e.reserve - e.reserve_taken) filter (where status <> 'problem' and clears_at <= now() and public.am_reserve_free(enrollment_id)),0)
    into waiting, frozen, cleared, reserve, freed
    from public.class_earnings e where e.tutor_id = p_tutor;
  select coalesce(sum(w.amount) filter (where w.status in ('requested','approved')),0),
         coalesce(sum(w.amount) filter (where w.status = 'paid'),0)
    into requested, withdrawn from public.withdrawals w where w.tutor_id = p_tutor;
  available := cleared + freed - requested - withdrawn;
end $$;

create or replace function public.my_balance() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); b record; s public.money_settings;
begin
  select * into b from public.am_balance(u);
  select * into s from public.money_settings;
  return to_jsonb(b) || jsonb_build_object('min_withdraw', s.min_withdraw,
    'number_end', (select right(number,3) from public.payout_accounts where tutor_id = u),
    'courses', coalesce((select jsonb_agg(x) from (
       select c.code, sum(e.net - e.reserve_taken) as earned, count(*) as classes
       from public.class_earnings e join public.money_plans m using (enrollment_id)
       join public.offerings o on o.id = m.offering_id join public.courses c on c.id = o.course_id
       where e.tutor_id = u and e.status <> 'problem' group by c.code order by c.code) x),'[]'),
    'history', coalesce((select jsonb_agg(x) from (
       select amount, status, note, created_at, payout_trx from public.withdrawals where tutor_id = u order by created_at desc limit 20) x),'[]'));
end $$;

create or replace function public.set_payout_number(p_number text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); n text := public.am_bkash(p_number);
begin
  if not exists (select 1 from public.tutor_profiles where user_id = u) then raise exception 'Only tutors can add a payout number.'; end if;
  insert into public.payout_accounts(tutor_id, number) values (u, n)
    on conflict (tutor_id) do update set number = excluded.number, changed_at = now()
    where public.payout_accounts.number <> excluded.number;
  insert into public.notifications(user_id, title, body, link)
    values (u, 'Payout number changed', 'If this was not you, contact the help desk now.', '#/help');
  perform public.am_log(u, 'payout_number_changed', u, '{}');
end $$;

create or replace function public.request_withdrawal(p_amount numeric) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); a public.payout_accounts; s public.money_settings; b record; amt numeric := round(p_amount,2); id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select * into s from public.money_settings;
  select * into a from public.payout_accounts where tutor_id = u;
  if a.tutor_id is null then raise exception 'Add your bKash number first.'; end if;
  if a.changed_at > now() - make_interval(hours => s.payout_change_hold_hours) then
    raise exception 'For your safety, withdrawals open % hours after a number is added or changed.', s.payout_change_hold_hours; end if;
  if exists (select 1 from public.withdrawals w where w.tutor_id = u and w.status in ('requested','approved')) then
    raise exception 'You already have a withdrawal in progress.'; end if;
  if amt is null or amt < s.min_withdraw then raise exception 'The minimum withdrawal is Tk %.', s.min_withdraw; end if;
  select * into b from public.am_balance(u);
  if amt > b.available then raise exception 'You can withdraw up to Tk %.', b.available; end if;
  insert into public.withdrawals(tutor_id, amount, number) values (u, amt, a.number) returning withdrawals.id into id;
  return id;
end $$;

create or replace function public.review_withdrawal(p_id uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); w public.withdrawals;
begin
  if not p_ok and length(btrim(coalesce(p_note,''))) < 5 then raise exception 'Write a short reason.'; end if;
  update public.withdrawals set status = case when p_ok then 'approved' else 'rejected' end, approved_by = a, note = left(p_note,500)
    where id = p_id and status = 'requested' returning * into w;
  if w.id is null then raise exception 'This request was already handled.'; end if;
  perform public.am_log(a, case when p_ok then 'withdrawal_approved' else 'withdrawal_rejected' end, p_id, '{}');
  insert into public.notifications(user_id, title, body, link) values (w.tutor_id,
    case when p_ok then 'Withdrawal approved' else 'Withdrawal rejected' end, p_note, '#/balance');
end $$;

create or replace function public.pay_withdrawal(p_id uuid, p_trx text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); t text := upper(btrim(coalesce(p_trx,''))); w public.withdrawals;
begin
  if t !~ '^[A-Z0-9]{8,12}$' then raise exception 'Enter the bKash TrxID.'; end if;
  select * into w from public.withdrawals where id = p_id for update;
  if w.id is null or w.status <> 'approved' then raise exception 'Approve this withdrawal first.'; end if;
  if (select two_person_payout from public.money_settings) and w.approved_by = a then
    raise exception 'A different admin must send this payment.'; end if;
  update public.withdrawals set status = 'paid', paid_by = a, payout_trx = t, paid_at = now() where id = p_id;
  perform public.am_log(a, 'withdrawal_paid', p_id, jsonb_build_object('trx', t));
  insert into public.notifications(user_id, title, body, link) values (w.tutor_id, 'Withdrawal paid', 'TrxID ' || t, '#/balance');
end $$;

create or replace function public.admin_money() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.am_admin();
  return jsonb_build_object(
    'collected', (select coalesce(sum(paid),0) from public.money_plans),
    'commission', (select coalesce(sum(round(gross * done_percent / 100, 2) - net),0) from public.class_earnings where status <> 'problem' and clears_at <= now()),
    'owed', (select coalesce(sum(net - reserve_taken),0) from public.class_earnings) - (select coalesce(sum(amount),0) from public.withdrawals where status = 'paid'),
    'withdrawn', (select coalesce(sum(amount),0) from public.withdrawals where status = 'paid'),
    'refunded', (select coalesce(sum(amount),0) from public.refunds where status = 'paid'),
    'withdrawals', coalesce((select jsonb_agg(x) from (select w.id, w.amount, w.number, w.status, w.created_at, t.display_name as tutor
       from public.withdrawals w left join public.tutor_profiles t on t.user_id = w.tutor_id where w.status in ('requested','approved') order by w.created_at) x),'[]'),
    'problems', coalesce((select jsonb_agg(x) from (select e.id, e.gross, e.problem, c.code, cs.starts_at, (select a.joined_at from public.class_attendance a where a.session_id = cs.id and a.user_id = e.tutor_id) as tutor_joined, (select a.joined_at from public.class_attendance a where a.session_id = cs.id and a.user_id = e.student_id) as student_joined, t.display_name as tutor, public.am_name(e.student_id) as student
       from public.class_earnings e join public.class_sessions cs on cs.id = e.session_id join public.offerings o on o.id = cs.offering_id
       join public.courses c on c.id = o.course_id left join public.tutor_profiles t on t.user_id = e.tutor_id
       where e.status = 'problem' order by e.created_at) x),'[]'),
    'refunds', coalesce((select jsonb_agg(x) from (select r.id, r.amount, r.bkash_number, r.status, r.source, r.created_at, public.am_name(r.student_id) as student
       from public.refunds r where r.status in ('waiting_choice','requested') order by r.created_at) x),'[]'),
    'courses', coalesce((select jsonb_agg(x) from (select m.enrollment_id, m.paid, m.classes, c.code, t.display_name as tutor, public.am_name(m.student_id) as student,
       (select count(*) from public.class_earnings e where e.enrollment_id = m.enrollment_id) as taught
       from public.money_plans m join public.offerings o on o.id = m.offering_id join public.courses c on c.id = o.course_id
       left join public.tutor_profiles t on t.user_id = m.tutor_id where m.stopped_at is null order by m.created_at desc limit 200) x),'[]'));
end $$;

create or replace function public.my_class_money() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  return jsonb_build_object(
    'credit_enabled', (select credit_enabled from public.money_settings), 'credit', public.am_credit(u),
    'due', coalesce((select jsonb_object_agg(e.id, to_jsonb(d)) from public.enrollments e cross join lateral public.am_due(e.id) d
       where e.student_id = u and e.status::text in ('trial','pending_payment','active') and d.amount is not null),'{}'),
    'payments', coalesce((select jsonb_agg(x) from (select enrollment_id, amount, status, note from public.course_payments where student_id = u order by created_at) x),'[]'),
    'reviewed', coalesce((select jsonb_agg(enrollment_id) from public.course_reviews where student_id = u),'[]'),
    'can_review', coalesce((select jsonb_agg(distinct enrollment_id) from public.class_earnings where student_id = u),'[]'),
    'classes', coalesce((select jsonb_agg(x) from (select e.id, c.code, cs.starts_at, cs.topic, e.clears_at, e.feedback
       from public.class_earnings e join public.class_sessions cs on cs.id = e.session_id
       join public.offerings o on o.id = cs.offering_id join public.courses c on c.id = o.course_id
       where e.student_id = u and e.status = 'ok' and e.feedback is null and e.clears_at > now() order by cs.starts_at) x),'[]'),
    'refunds', coalesce((select jsonb_agg(x) from (select id, amount, source, choice, status, payout_trx, created_at
       from public.refunds where student_id = u order by created_at desc) x),'[]'));
end $$;

-- ----------------------------------------------------------------- community
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities(id),
  course_id uuid references public.courses(id),
  author_id uuid not null references public.profiles(id),
  title text not null, body text not null, best_answer uuid,
  hidden boolean not null default false, created_at timestamptz not null default now()
);
create index if not exists community_posts_uni on public.community_posts(university_id, created_at desc);
create table if not exists public.community_answers (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id), is_tutor boolean not null,
  body text not null, hidden boolean not null default false, created_at timestamptz not null default now()
);
create index if not exists community_answers_post on public.community_answers(post_id, created_at);

create or replace function public.am_my_uni() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); v uuid;
begin
  select university_id into v from public.profiles where id = u;
  if v is null then raise exception 'Choose your university first.'; end if;
  return v;
end $$;

create or replace function public.community_ask(p_course uuid, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); v uuid := public.am_my_uni(); id uuid;
begin
  if p_course is not null and not exists (select 1 from public.courses c where c.id = p_course and c.university_id = v) then
    raise exception 'That course is not at your university.'; end if;
  if (select count(*) from public.community_posts p where p.author_id = u and p.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You can ask 5 questions an hour. Please try again later.'; end if;
  insert into public.community_posts(university_id, course_id, author_id, title, body)
    values (v, p_course, u, public.am_text(p_title,5,150), public.am_text(p_body,5,3000)) returning community_posts.id into id;
  return id;
end $$;

create or replace function public.community_answer(p_post uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); v uuid := public.am_my_uni(); p public.community_posts; id uuid;
begin
  select * into p from public.community_posts x where x.id = p_post and not x.hidden;
  if p.id is null or p.university_id <> v then raise exception 'You can answer only at your own university.'; end if;
  if (select count(*) from public.community_answers a where a.author_id = u and a.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'That is a lot of answers. Please try again later.'; end if;
  insert into public.community_answers(post_id, author_id, is_tutor, body)
    values (p_post, u, exists (select 1 from public.tutor_profiles t where t.user_id = u and t.is_active), public.am_text(p_body,2,3000))
    returning community_answers.id into id;
  if p.author_id <> u then insert into public.notifications(user_id, title, body, link)
    values (p.author_id, 'New answer to your question', left(p.title,100), '#/question/' || p.id); end if;
  return id;
end $$;

create or replace function public.community_best(p_answer uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  update public.community_posts p set best_answer = a.id from public.community_answers a
    where a.id = p_answer and not a.hidden and p.id = a.post_id and p.author_id = u;
  if not found then raise exception 'Only the person who asked can choose the best answer.'; end if;
end $$;

create or replace function public.community_hide(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  if not exists (select 1 from public.profiles p where p.id = u and p.role::text = 'admin')
     and not exists (select 1 from public.staff_members s where s.user_id = u and s.active and to_jsonb(s.permissions) ? 'posts.moderate') then
    raise exception 'Only staff can hide posts.'; end if;
  if p_kind = 'post' then update public.community_posts set hidden = true where id = p_id;
  else update public.community_answers set hidden = true where id = p_id; end if;
  perform public.am_log(u, 'post_hidden', p_id, jsonb_build_object('kind', p_kind));
end $$;

create or replace function public.community_list(p_university uuid, p_course uuid default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x),'[]') from (
    select p.id, p.title, left(p.body,240) as body, c.code, p.created_at, public.am_name(p.author_id) as author,
      p.best_answer is not null as solved,
      (select count(*) from public.community_answers a where a.post_id = p.id and not a.hidden) as answers
    from public.community_posts p left join public.courses c on c.id = p.course_id
    where p.university_id = p_university and not p.hidden and (p_course is null or p.course_id = p_course)
    order by p.created_at desc limit 60) x;
$$;

create or replace function public.community_thread(p_post uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'title', p.title, 'body', p.body, 'code', c.code, 'created_at', p.created_at,
    'author', public.am_name(p.author_id), 'mine', coalesce(p.author_id = auth.uid(), false), 'university_id', p.university_id,
    'answers', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'is_tutor', a.is_tutor, 'created_at', a.created_at,
        'author', public.am_name(a.author_id), 'best', coalesce(a.id = p.best_answer, false)) order by coalesce(a.id = p.best_answer, false) desc, a.is_tutor desc, a.created_at)
      from public.community_answers a where a.post_id = p.id and not a.hidden),'[]'))
  from public.community_posts p left join public.courses c on c.id = p.course_id where p.id = p_post and not p.hidden;
$$;

-- -------------------------------------------------- tutor offers on requests
create table if not exists public.request_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.course_requests(id) on delete cascade,
  offering_id uuid not null references public.offerings(id), tutor_id uuid not null,
  message text not null, status text not null default 'sent' check (status in ('sent','accepted','declined')),
  created_at timestamptz not null default now(), unique (request_id, tutor_id)
);

create or replace function public.send_offer(p_request uuid, p_offering uuid, p_message text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); r record;
begin
  select q.id, q.student_id, q.university_id, q.title into r from public.course_requests q where q.id = p_request and q.status::text = 'open';
  if r.id is null then raise exception 'This request is closed.'; end if;
  if r.student_id = u then raise exception 'You cannot answer your own request.'; end if;
  if not exists (select 1 from public.offerings o join public.courses c on c.id = o.course_id
      where o.id = p_offering and o.tutor_id = u and o.status::text = 'active' and c.university_id = r.university_id) then
    raise exception 'Choose one of your active courses at this university.'; end if;
  begin
    insert into public.request_offers(request_id, offering_id, tutor_id, message) values (p_request, p_offering, u, public.am_text(p_message,10,600));
  exception when unique_violation then raise exception 'You already sent an offer for this request.'; end;
  insert into public.notifications(user_id, title, body, link) values (r.student_id, 'A tutor sent you an offer', left(r.title,100), '#/requests');
end $$;

create or replace function public.my_offers() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  return coalesce((select jsonb_agg(x) from (select f.id, f.request_id, f.offering_id, f.message, f.status, q.title, c.code, o.price_bdt,
      t.display_name, t.rating_public, t.rating_count
    from public.request_offers f join public.course_requests q on q.id = f.request_id join public.offerings o on o.id = f.offering_id
    join public.courses c on c.id = o.course_id join public.tutor_profiles t on t.user_id = f.tutor_id
    where q.student_id = u and f.status = 'sent' order by f.created_at) x),'[]');
end $$;

create or replace function public.answer_offer(p_offer uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); f record;
begin
  select x.id, x.request_id, x.offering_id, x.tutor_id, q.title into f from public.request_offers x
    join public.course_requests q on q.id = x.request_id where x.id = p_offer and q.student_id = u and x.status = 'sent' for update of x;
  if f.id is null then raise exception 'Offer not found.'; end if;
  if p_accept then perform public.enroll_in_offering(f.offering_id); end if;
  update public.request_offers set status = case when p_accept then 'accepted' else 'declined' end where id = f.id;
  insert into public.notifications(user_id, title, body, link) values (f.tutor_id,
    case when p_accept then 'Your offer was accepted' else 'Your offer was declined' end, left(f.title,100), '#/tutor');
end $$;

-- -------------------------------------------------- account hardening + bans
create or replace function public.am_profile_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare d jsonb;
begin
  if current_user in ('authenticated','anon') then
    if new.role is distinct from old.role or new.is_banned is distinct from old.is_banned or new.email is distinct from old.email or new.id is distinct from old.id then
      raise exception 'You cannot change this.'; end if;
    if new.university_id is distinct from old.university_id then
      if old.university_id is not null then raise exception 'Contact the help desk to change university.'; end if;
      select to_jsonb(email_domains) into d from public.universities where id = new.university_id;
      if jsonb_typeof(d) = 'array' and jsonb_array_length(d) > 0 and not exists (select 1 from jsonb_array_elements_text(d) x where lower(btrim(x, ' @')) = lower(split_part(old.email,'@',2))) then
        raise exception 'Sign in with your university email to join this campus.'; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists am_profile_guard on public.profiles;
create trigger am_profile_guard before update on public.profiles for each row execute function public.am_profile_guard();

-- A trial of N classes ends when the Nth coming class ends.
create or replace function public.am_trial_end(p_offering uuid, p_from timestamptz, p_n int) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select ends_at from public.class_sessions where offering_id = p_offering and not coalesce(cancelled,false) and starts_at >= p_from order by starts_at offset p_n - 1 limit 1;
$$;
create or replace function public.am_sessions_changed() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; e record; t timestamptz;
begin
  select trial_classes into n from public.offerings where id = new.offering_id;
  if coalesce(n,0) > 0 then
    for e in select id, trial_started_at from public.enrollments where offering_id = new.offering_id and status::text = 'trial' and trial_ends_at > now() loop
      t := public.am_trial_end(new.offering_id, coalesce(e.trial_started_at, now()), n);
      if t is not null then update public.enrollments set trial_ends_at = t where id = e.id and trial_ends_at is distinct from t; end if;
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists am_sessions_changed on public.class_sessions;
create trigger am_sessions_changed after insert or update of starts_at, ends_at, cancelled on public.class_sessions for each row execute function public.am_sessions_changed();

-- A student may join only courses at their own university, with at most two open trials.
create or replace function public.am_enroll_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare su uuid; cu uuid; tu uuid; tr int;
begin
  select university_id into su from public.profiles where id = new.student_id;
  select c.university_id, o.tutor_id into cu, tu from public.offerings o join public.courses c on c.id = o.course_id where o.id = new.offering_id;
  select f.trial_classes into tr from public.offerings f where f.id = new.offering_id;
  if su is null then raise exception 'Choose your university first.'; end if;
  if su <> cu then raise exception 'You can join courses only at your own university.'; end if;
  if tu = new.student_id then raise exception 'You cannot join your own course.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.student_id::text, 1));
  if tr = 0 then new.status := 'pending_payment'; new.trial_ends_at := now(); return new; end if;
  if tr is not null then new.trial_ends_at := coalesce(public.am_trial_end(new.offering_id, now(), tr), now() + interval '14 days'); end if;
  if (select count(*) from public.enrollments e where e.student_id = new.student_id and e.status::text = 'trial' and e.trial_ends_at > now()) >= 2 then
    raise exception 'You already have two free trials open. Finish one first.'; end if;
  return new;
end $$;
drop trigger if exists am_enroll_guard on public.enrollments;
create trigger am_enroll_guard before insert on public.enrollments for each row execute function public.am_enroll_guard();

create or replace function public.am_request_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.university_id is distinct from (select university_id from public.profiles where id = new.student_id) then
    raise exception 'Post requests at your own university.'; end if;
  return new;
end $$;
drop trigger if exists am_request_guard on public.course_requests;
create trigger am_request_guard before insert on public.course_requests for each row execute function public.am_request_guard();

create or replace function public.admin_users(p_query text default '') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := '%' || replace(replace(replace(btrim(coalesce(p_query,'')),'\','\\'),'%','\%'),'_','\_') || '%';
begin
  perform public.am_admin();
  return coalesce((select jsonb_agg(x) from (select p.id, p.full_name, p.email, p.role::text as role, p.is_banned, v.short_name, (select count(*) from public.strikes k where k.user_id = p.id and k.created_at > now() - interval '180 days') as strikes
    from public.profiles p left join public.universities v on v.id = p.university_id
    where p.full_name ilike q or p.email ilike q order by p.is_banned desc, p.email limit 50) x),'[]');
end $$;

create or replace function public.set_ban(p_user uuid, p_ban boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin();
begin
  if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Write a short reason.'; end if;
  if p_user = a or exists (select 1 from public.profiles where id = p_user and role::text = 'admin') then raise exception 'An admin cannot be banned here.'; end if;
  update public.profiles set is_banned = p_ban where id = p_user;
  if not found then raise exception 'User not found.'; end if;
  perform public.am_log(a, case when p_ban then 'user_banned' else 'user_restored' end, p_user, jsonb_build_object('reason', left(p_reason,500)));
end $$;

-- Course status can change only inside the site's own functions.
create or replace function public.am_enrollment_lock() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated','anon') then raise exception 'You cannot change this.'; end if;
  return new;
end $$;
do $$ begin
  drop trigger if exists am_enrollment_lock on public.enrollments;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not p.prosecdef
     and p.proname in ('enroll_in_offering','complete_enrollment','extend_trial','raise_dispute','verify_payment','submit_payment')) then
    create trigger am_enrollment_lock before insert or update on public.enrollments for each row execute function public.am_enrollment_lock();
  end if;
end $$;

-- ------------------------------------------- class page, attendance, feedback
create table if not exists public.class_attendance (
  session_id uuid not null references public.class_sessions(id) on delete cascade, user_id uuid not null,
  joined_at timestamptz not null default now(), primary key (session_id, user_id)
);
create table if not exists public.student_notes (
  enrollment_id uuid primary key references public.enrollments(id) on delete cascade, body text not null, updated_at timestamptz not null default now()
);

create or replace function public.am_member(p_offering uuid, p_user uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (select 1 from public.offerings where id = p_offering and tutor_id = p_user) then 'tutor'
    when exists (select 1 from public.enrollments e where e.offering_id = p_offering and e.student_id = p_user
      and (e.status::text in ('active','completed') or (e.status::text = 'trial' and e.trial_ends_at > now()))) then 'student' end;
$$;

create or replace function public.join_class(p_session uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); s record;
begin
  select id, offering_id, starts_at, ends_at, cancelled, meeting_url into s from public.class_sessions where id = p_session;
  if s.id is null or public.am_member(s.offering_id, u) is null then raise exception 'This class is not open for you. Check your payment.'; end if;
  if s.cancelled then raise exception 'This class was cancelled.'; end if;
  if now() < s.starts_at - interval '15 minutes' then raise exception 'You can join 15 minutes before class.'; end if;
  if now() > s.ends_at + interval '30 minutes' then raise exception 'This class has ended.'; end if;
  if s.meeting_url is null or s.meeting_url !~ '^https://' then
    -- No link was saved for this class: make one private room, the same for everybody.
    update public.class_sessions set meeting_url = 'https://meet.jit.si/AmusingMentor-' || replace(gen_random_uuid()::text,'-','')
      where id = s.id and (meeting_url is null or meeting_url !~ '^https://');
    select meeting_url into s.meeting_url from public.class_sessions where id = p_session;
  end if;
  insert into public.class_attendance(session_id, user_id) values (s.id, u) on conflict do nothing;
  return s.meeting_url;
end $$;

create or replace function public.watch_class(p_session uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); s record;
begin
  select offering_id, recording_url into s from public.class_sessions where id = p_session;
  if s.offering_id is null or public.am_member(s.offering_id, u) is null then raise exception 'This recording is not open for you. Check your payment.'; end if;
  if s.recording_url is null or s.recording_url !~ '^https://' then raise exception 'There is no recording yet.'; end if;
  return s.recording_url;
end $$;

create or replace function public.set_class_topic(p_session uuid, p_topic text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  update public.class_sessions s set topic = public.am_text(p_topic, 2, 200) from public.offerings o where s.id = p_session and o.id = s.offering_id and o.tutor_id = u;
  if not found then raise exception 'Class not found.'; end if;
end $$;

create or replace function public.set_student_note(p_enrollment uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); st uuid;
begin
  select e.student_id into st from public.enrollments e join public.offerings o on o.id = e.offering_id where e.id = p_enrollment and o.tutor_id = u;
  if st is null then raise exception 'Student not found.'; end if;
  insert into public.student_notes(enrollment_id, body) values (p_enrollment, public.am_text(p_body, 3, 1000))
    on conflict (enrollment_id) do update set body = excluded.body, updated_at = now();
  insert into public.notifications(user_id, title, body, link) values (st, 'New feedback from your tutor', null, '#/dashboard');
end $$;

create or replace function public.class_page(p_offering uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); r text := public.am_member(p_offering, u); o record;
begin
  if r is null then return null; end if;
  select f.id, c.code, coalesce(f.display_title, c.title) as title, f.topic, f.tutor_id, f.paid_classes, t.display_name into o
    from public.offerings f join public.courses c on c.id = f.course_id left join public.tutor_profiles t on t.user_id = f.tutor_id where f.id = p_offering;
  return jsonb_build_object('role', r, 'code', o.code, 'title', o.title, 'topic', o.topic, 'tutor', o.display_name, 'paid_classes', o.paid_classes,
    'classes', coalesce((select jsonb_agg(x) from (select s.id, s.starts_at, s.ends_at, s.topic, coalesce(s.cancelled,false) as cancelled, s.recording_url is not null as recorded,
        exists (select 1 from public.class_earnings e where e.session_id = s.id) as delivered,
        exists (select 1 from public.class_attendance a where a.session_id = s.id and a.user_id = u) as attended
      from public.class_sessions s where s.offering_id = p_offering order by s.starts_at limit 250) x),'[]'),
    'note', (select n.body from public.student_notes n join public.enrollments e on e.id = n.enrollment_id where e.offering_id = p_offering and e.student_id = u limit 1),
    'students', case when r = 'tutor' then coalesce((select jsonb_agg(x) from (select e.id, public.am_name(e.student_id) as name, e.status::text as status,
        (select count(*) from public.class_attendance a join public.class_sessions s on s.id = a.session_id where s.offering_id = p_offering and a.user_id = e.student_id) as attended,
        (select count(*) from public.class_sessions s where s.offering_id = p_offering and not coalesce(s.cancelled,false) and s.ends_at < now() and s.starts_at >= e.trial_started_at) as held,
        (select n.body from public.student_notes n where n.enrollment_id = e.id) as note
      from public.enrollments e where e.offering_id = p_offering order by e.trial_started_at) x),'[]') end);
end $$;

-- ------------------------------------------------- ratings for each course
create table if not exists public.course_reviews (
  enrollment_id uuid primary key references public.enrollments(id), student_id uuid not null, tutor_id uuid not null, course_id uuid not null,
  rating int not null check (rating between 1 and 5), comment text, hidden boolean not null default false, created_at timestamptz not null default now()
);
create index if not exists course_reviews_tutor on public.course_reviews(tutor_id, course_id);

create or replace function public.review_course(p_enrollment uuid, p_rating int, p_comment text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); e record; av numeric; n int;
begin
  select en.id, o.tutor_id, o.course_id into e from public.enrollments en join public.offerings o on o.id = en.offering_id where en.id = p_enrollment and en.student_id = u;
  if e.id is null or not exists (select 1 from public.class_earnings where enrollment_id = p_enrollment) then raise exception 'You can review after your first paid class.'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars.'; end if;
  insert into public.course_reviews(enrollment_id, student_id, tutor_id, course_id, rating, comment)
    values (p_enrollment, u, e.tutor_id, e.course_id, p_rating, case when btrim(coalesce(p_comment,'')) = '' then null else public.am_text(p_comment, 3, 1000) end)
    on conflict do nothing;
  if not found then raise exception 'You already reviewed this course.'; end if;
  select avg(rating), count(*) into av, n from public.course_reviews where tutor_id = e.tutor_id;
  if n >= 3 then update public.tutor_profiles set rating_public = round(av,2), rating_count = n where user_id = e.tutor_id; end if;
end $$;

-- Scores and words appear only after 3 reviews, in mixed order, with no date or name.
create or replace function public.course_ratings(p_tutor uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.code),'[]') from (
    select c.id as course_id, c.code, count(*) as count, case when count(*) >= 3 then round(avg(r.rating),1) end as rating,
      case when count(*) >= 3 then jsonb_agg(jsonb_build_object('rating', r.rating, 'comment', r.comment) order by md5(r.enrollment_id::text)) filter (where r.comment is not null and not r.hidden) end as comments
    from public.course_reviews r join public.courses c on c.id = r.course_id where r.tutor_id = p_tutor group by c.id, c.code) x;
$$;

-- --------------------------------------------- department and interests
create table if not exists public.user_interests (user_id uuid primary key references public.profiles(id), department text, codes text[] not null default '{}');
create or replace function public.set_interests(p_department text, p_codes text[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); d text := upper(btrim(coalesce(p_department,''))); c text[];
begin
  if d !~ '^[A-Z]{0,6}$' then raise exception 'Use the short department code, such as CSE.'; end if;
  select coalesce(array_agg(distinct x),'{}') into c from (select upper(regexp_replace(y,'[^A-Za-z0-9]','','g')) x from unnest(p_codes[1:20]) y) z where x ~ '^[A-Z]{2,4}[0-9]{2,4}[A-Z]?$';
  insert into public.user_interests values (u, nullif(d,''), c) on conflict (user_id) do update set department = excluded.department, codes = excluded.codes;
end $$;
create or replace function public.my_interests() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  return jsonb_build_object('department', (select department from public.user_interests where user_id = u), 'codes', coalesce((select to_jsonb(codes) from public.user_interests where user_id = u),'[]'),
    'teaches', coalesce((select jsonb_agg(distinct c.code) from public.offerings o join public.courses c on c.id = o.course_id where o.tutor_id = u),'[]'));
end $$;

-- ------------------------------------------------------------------- strikes
create table if not exists public.strikes (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), reason text not null, given_by uuid not null, created_at timestamptz not null default now());
create or replace function public.give_strike(p_user uuid, p_reason text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_admin(); n int;
begin
  if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Write a short reason.'; end if;
  if not exists (select 1 from public.profiles where id = p_user and role::text not in ('admin')) then raise exception 'User not found.'; end if;
  insert into public.strikes(user_id, reason, given_by) values (p_user, left(p_reason,500), a);
  select count(*) into n from public.strikes where user_id = p_user and created_at > now() - interval '180 days';
  insert into public.notifications(user_id, title, body, link) values (p_user, 'Warning ' || n || ' of 3', left(p_reason,500), '#/help');
  if n >= 3 then update public.profiles set is_banned = true where id = p_user; end if;
  perform public.am_log(a, 'strike', p_user, jsonb_build_object('count', n, 'reason', left(p_reason,500)));
  return n;
end $$;

-- --------------------------------------------- study timer and records
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id), course_id uuid references public.courses(id),
  started_at timestamptz not null default now(), last_ping timestamptz not null default now(), seconds int not null default 0, ended_at timestamptz
);
create index if not exists study_sessions_user on public.study_sessions(user_id, started_at);
create unique index if not exists study_sessions_one_open on public.study_sessions(user_id) where ended_at is null;

-- The server measures the time. A page can only say "still here", never "I studied 5 hours".
create or replace function public.study_start(p_course uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); i uuid;
begin
  if p_course is not null and not exists (select 1 from public.courses c where c.id = p_course and c.university_id = public.am_my_uni()) then raise exception 'That course is not at your university.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 5));
  if (select count(*) from public.study_sessions where user_id = u and started_at > now() - interval '1 day') >= 60 then raise exception 'That is a lot of sessions today. Take a break.'; end if;
  update public.study_sessions set ended_at = last_ping where user_id = u and ended_at is null;
  insert into public.study_sessions(user_id, course_id) values (u, p_course) returning id into i;
  return i;
end $$;
create or replace function public.study_ping(p_id uuid, p_stop boolean default false) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); s public.study_sessions; gap int;
begin
  select * into s from public.study_sessions where id = p_id and user_id = u for update;
  if s.id is null then raise exception 'Study session not found.'; end if;
  if s.ended_at is not null then return s.seconds; end if;
  gap := extract(epoch from now() - s.last_ping)::int;
  if gap > 150 then gap := 0; end if;
  s.seconds := least(s.seconds + gap, 14400);
  update public.study_sessions set seconds = s.seconds, last_ping = now(), ended_at = case when p_stop or s.seconds >= 14400 then now() end where id = s.id;
  return s.seconds;
end $$;

create or replace function public.my_progress() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); today date := (now() at time zone 'Asia/Dhaka')::date; d date; st int := 0; days date[]; r jsonb;
begin
  with t as (
    select (s.started_at at time zone 'Asia/Dhaka')::date as day, c.code, s.seconds / 60.0 as study, 0::numeric as class, 0 as classes
      from public.study_sessions s left join public.courses c on c.id = s.course_id where s.user_id = u and s.seconds > 0
    union all
    select (cs.starts_at at time zone 'Asia/Dhaka')::date, c.code, 0, greatest(extract(epoch from cs.ends_at - greatest(cs.starts_at, a.joined_at)) / 60.0, 0), 1
      from public.class_attendance a join public.class_sessions cs on cs.id = a.session_id join public.offerings o on o.id = cs.offering_id join public.courses c on c.id = o.course_id
      where a.user_id = u and cs.ends_at <= now() and not coalesce(cs.cancelled, false))
  select jsonb_build_object(
      'study_min', coalesce(round(sum(study)),0), 'class_min', coalesce(round(sum(class)),0), 'classes', coalesce(sum(classes),0),
      'today_min', coalesce(round(sum(study + class) filter (where day = today)),0), 'week_min', coalesce(round(sum(study + class) filter (where day > today - 7)),0),
      'courses', coalesce((select jsonb_agg(x order by x.minutes desc) from (select coalesce(t2.code,'Other') as code, round(sum(t2.study + t2.class)) as minutes, sum(t2.classes) as classes from t t2 group by 1) x),'[]'),
      'days', (select jsonb_agg(jsonb_build_object('day', g::date, 'min', coalesce((select round(sum(t3.study + t3.class)) from t t3 where t3.day = g::date),0)) order by g) from generate_series(today - 13, today, interval '1 day') g)),
    array_agg(distinct day) filter (where study + class >= 1)
    into r, days from t;
  d := case when today = any(days) then today else today - 1 end;
  while d = any(days) loop st := st + 1; d := d - 1; end loop;
  return r || jsonb_build_object('streak', st,
    'questions', (select count(*) from public.community_posts where author_id = u and not hidden),
    'answers', (select count(*) from public.community_answers where author_id = u and not hidden),
    'best', (select count(*) from public.community_posts p join public.community_answers a on a.id = p.best_answer where a.author_id = u),
    'shared', (select count(*) from public.library_items where author_id = u and status = 'live'),
    'helpful', (select count(*) from public.library_marks m join public.library_items i on i.id = m.item_id where i.author_id = u),
    'taught', (select count(distinct session_id) from public.class_earnings where tutor_id = u),
    'taught_min', (select coalesce(round(sum(extract(epoch from cs.ends_at - cs.starts_at) / 60)),0) from public.class_sessions cs where cs.id in (select session_id from public.class_earnings where tutor_id = u)),
    'students', (select count(distinct student_id) from public.class_earnings where tutor_id = u));
end $$;

create or replace function public.my_records() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  return coalesce((select jsonb_agg(x order by x.at desc) from (select * from (
    select s.started_at as at, 'study' as kind, 'Studied ' || coalesce(c.code, 'on your own') as title, greatest(round(s.seconds/60.0),1) || ' min' as detail, '#/study' as link
      from public.study_sessions s left join public.courses c on c.id = s.course_id where s.user_id = u and s.seconds >= 30
    union all select a.joined_at, case when o.tutor_id = u then 'teach' else 'class' end, case when o.tutor_id = u then 'Opened your ' else 'Joined ' end || c.code || ' class', cs.topic, '#/class/' || o.id
      from public.class_attendance a join public.class_sessions cs on cs.id = a.session_id join public.offerings o on o.id = cs.offering_id join public.courses c on c.id = o.course_id where a.user_id = u
    union all select min(e.created_at), 'teach', 'Marked ' || c.code || ' class delivered', count(*) || ' paying student' || case when count(*) = 1 then '' else 's' end || ', Tk ' || sum(e.net), '#/balance'
      from public.class_earnings e join public.class_sessions cs on cs.id = e.session_id join public.offerings o on o.id = cs.offering_id join public.courses c on c.id = o.course_id where e.tutor_id = u group by e.session_id, c.code
    union all select e.trial_started_at, 'join', 'Joined ' || c.code, null, '#/class/' || o.id from public.enrollments e join public.offerings o on o.id = e.offering_id join public.courses c on c.id = o.course_id where e.student_id = u
    union all select p.created_at, 'money', 'Paid for ' || c.code, 'Tk ' || p.amount || ', ' || p.status, '#/dashboard' from public.course_payments p join public.enrollments e on e.id = p.enrollment_id join public.offerings o on o.id = e.offering_id join public.courses c on c.id = o.course_id where p.student_id = u
    union all select r.created_at, 'money', 'Refund', 'Tk ' || r.amount || ', ' || replace(r.status,'_',' '), '#/dashboard' from public.refunds r where r.student_id = u
    union all select w.created_at, 'money', 'Withdrawal', 'Tk ' || w.amount || ', ' || w.status, '#/balance' from public.withdrawals w where w.tutor_id = u
    union all select p.created_at, 'talk', 'Asked a question', left(p.title,100), '#/question/' || p.id from public.community_posts p where p.author_id = u and not p.hidden
    union all select a.created_at, 'talk', 'Answered a question', left(p.title,100), '#/question/' || p.id from public.community_answers a join public.community_posts p on p.id = a.post_id where a.author_id = u and not a.hidden
    union all select i.created_at, 'share', 'Shared in the library', left(i.title,100), '#/library/' || i.course_id from public.library_items i where i.author_id = u and i.status <> 'removed'
  ) all_rows order by at desc limit 120) x),'[]');
end $$;

-- -------------------------------------------- course library, by campus
alter table public.money_settings add column if not exists library_uploads boolean not null default false;
create table if not exists public.library_items (
  id uuid primary key default gen_random_uuid(), university_id uuid not null references public.universities(id), course_id uuid not null references public.courses(id),
  author_id uuid not null references public.profiles(id), by_tutor boolean not null, kind text not null check (kind in ('note','question','material')),
  title text not null, body text, file_path text unique, status text not null default 'live' check (status in ('live','waiting','removed')),
  note text, opens int not null default 0, created_at timestamptz not null default now(), check (body is not null or file_path is not null)
);
create index if not exists library_items_course on public.library_items(course_id, created_at desc);
create table if not exists public.library_marks (item_id uuid not null references public.library_items(id) on delete cascade, user_id uuid not null, primary key (item_id, user_id));
create table if not exists public.library_reports (item_id uuid not null references public.library_items(id) on delete cascade, user_id uuid not null, reason text not null, created_at timestamptz not null default now(), primary key (item_id, user_id));

create or replace function public.library_add(p_course uuid, p_kind text, p_title text, p_body text, p_file text, p_allowed boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); v uuid := public.am_my_uni(); t boolean; s text; b text := btrim(coalesce(p_body,''));
begin
  if not coalesce(p_allowed,false) then raise exception 'Confirm that you are allowed to share this.'; end if;
  if not exists (select 1 from public.courses c where c.id = p_course and c.university_id = v) then raise exception 'That course is not at your university.'; end if;
  if (select count(*) from public.library_items where author_id = u and created_at > now() - interval '1 day') >= 15 then raise exception 'You can share 15 things a day. Please continue tomorrow.'; end if;
  if p_file is not null and (p_file !~ ('^' || u::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$')) then raise exception 'That file cannot be shared.'; end if;
  if p_file is not null and not (select library_uploads from public.money_settings) then raise exception 'File sharing is not switched on yet.'; end if;
  if p_file is null and length(b) < 10 then raise exception 'Write at least 10 characters or add a file.'; end if;
  t := exists (select 1 from public.tutor_profiles where user_id = u and is_active);
  s := case when p_file is null or t then 'live' else 'waiting' end;
  insert into public.library_items(university_id, course_id, author_id, by_tutor, kind, title, body, file_path, status)
    values (v, p_course, u, t, p_kind, public.am_text(p_title,3,150), case when b = '' then null else public.am_text(b,3,8000) end, p_file, s);
  return s;
end $$;
create or replace function public.library_shelf(p_university uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.items desc, x.code),'[]') from (select c.id, c.code, c.title, count(*) as items, count(*) filter (where i.kind='note') as notes,
    count(*) filter (where i.kind='question') as questions, count(*) filter (where i.kind='material') as materials
    from public.library_items i join public.courses c on c.id = i.course_id where i.university_id = p_university and i.status = 'live' group by c.id, c.code, c.title) x;
$$;
create or replace function public.library_course(p_course uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title, 'university_id', c.university_id, 'uploads', (select library_uploads from public.money_settings),
    'items', coalesce((select jsonb_agg(x) from (select i.id, i.kind, i.title, left(i.body,220) as peek, i.file_path is not null as has_file, i.by_tutor, i.status, i.note, public.am_name(i.author_id) as author, i.created_at, i.opens,
        coalesce(i.author_id = auth.uid(), false) as mine, (select count(*) from public.library_marks m where m.item_id = i.id) as helpful, exists (select 1 from public.library_marks m where m.item_id = i.id and m.user_id = auth.uid()) as marked
      from public.library_items i where i.course_id = c.id and (i.status = 'live' or (i.author_id = auth.uid() and i.status <> 'removed')) order by helpful desc, i.created_at desc limit 200) x),'[]'))
  from public.courses c where c.id = p_course;
$$;
create or replace function public.library_open(p_item uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid(); i public.library_items;
begin
  select * into i from public.library_items where id = p_item;
  if i.id is null or not public.library_can_read_item(i.id, u) then raise exception 'Open this from your own university library.'; end if;
  update public.library_items set opens = opens + 1 where id = i.id and author_id <> u;
  return jsonb_build_object('title', i.title, 'body', i.body, 'file', i.file_path);
end $$;
create or replace function public.library_can_read_item(p_item uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.library_items i join public.profiles p on p.id = p_user where i.id = p_item and not p.is_banned and (i.author_id = p_user
    or (i.status = 'live' and p.university_id = i.university_id) or p.role::text = 'admin'
    or exists (select 1 from public.staff_members s where s.user_id = p_user and s.active and to_jsonb(s.permissions) ? 'posts.moderate')));
$$;
create or replace function public.library_helpful(p_item uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  if not exists (select 1 from public.library_items where id = p_item and status = 'live' and author_id <> u and university_id = public.am_my_uni()) then raise exception 'You cannot mark this one.'; end if;
  delete from public.library_marks where item_id = p_item and user_id = u;
  if not found then insert into public.library_marks values (p_item, u); end if;
end $$;
create or replace function public.library_report(p_item uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Write a short reason.'; end if;
  if not exists (select 1 from public.library_items where id = p_item and status = 'live' and university_id = public.am_my_uni()) then raise exception 'You cannot report this one.'; end if;
  insert into public.library_reports(item_id, user_id, reason) values (p_item, u, left(p_reason,500)) on conflict do nothing;
  if (select count(*) from public.library_reports where item_id = p_item) >= 3 then update public.library_items set status = 'waiting' where id = p_item; end if;
end $$;
create or replace function public.library_remove(p_item uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.library_items set status = 'removed' where id = p_item and author_id = public.am_uid();
  if not found then raise exception 'You can remove only your own items.'; end if;
end $$;
create or replace function public.library_queue() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.am_staff('posts.moderate');
  return coalesce((select jsonb_agg(x) from (select i.id, i.kind, i.title, i.body, i.status, i.file_path is not null as has_file, c.code, v.short_name as campus, public.am_name(i.author_id) as author, i.created_at,
      (select jsonb_agg(r.reason) from public.library_reports r where r.item_id = i.id) as reports
    from public.library_items i join public.courses c on c.id = i.course_id join public.universities v on v.id = i.university_id
    where i.status = 'waiting' or (i.status = 'live' and exists (select 1 from public.library_reports r where r.item_id = i.id)) order by i.created_at limit 100) x),'[]');
end $$;
create or replace function public.library_review(p_item uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public.am_staff('posts.moderate'); i public.library_items;
begin
  if not p_ok and length(btrim(coalesce(p_note,''))) < 5 then raise exception 'Write a short reason.'; end if;
  update public.library_items set status = case when p_ok then 'live' else 'removed' end, note = left(p_note,300) where id = p_item and status <> 'removed' returning * into i;
  if i.id is null then raise exception 'This was already handled.'; end if;
  delete from public.library_reports where item_id = i.id;
  perform public.am_log(a, case when p_ok then 'library_approved' else 'library_removed' end, i.id, '{}');
  insert into public.notifications(user_id, title, body, link) values (i.author_id, case when p_ok then 'Your library item is live' else 'Your library item was removed' end, coalesce(p_note, i.title), '#/library/' || i.course_id);
end $$;
-- Used by the file storage rules below.
create or replace function public.library_can_read(p_path text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (select 1 from public.library_items i where i.file_path = p_path and public.library_can_read_item(i.id, auth.uid()));
$$;
create or replace function public.library_can_upload(p_path text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select split_part(p_path,'/',1) = auth.uid()::text and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_banned and p.university_id is not null)
    and (select count(*) from public.library_items where author_id = auth.uid() and created_at > now() - interval '1 day') < 15;
$$;

-- ----------------------------------- questions the quick helper could not answer
create table if not exists public.helper_misses (id bigint generated always as identity primary key, user_id uuid not null, question text not null, created_at timestamptz not null default now());
create or replace function public.helper_miss(p_question text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public.am_uid();
begin
  if (select count(*) from public.helper_misses where user_id = u and created_at > now() - interval '1 day') >= 20 or length(btrim(coalesce(p_question,''))) < 3 then return; end if;
  insert into public.helper_misses(user_id, question) values (u, left(regexp_replace(p_question, '[0-9০-৯]{5,}|\S+@\S+', '…', 'g'), 200));
end $$;
create or replace function public.helper_missed() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.am_staff('support.handle');
  return coalesce((select jsonb_agg(x) from (select lower(btrim(question)) as question, count(*) as times, max(created_at) as last from public.helper_misses where created_at > now() - interval '60 days' group by 1 order by 2 desc, 3 desc limit 60) x),'[]');
end $$;

-- -------------------------------------------------------------------- access
-- New tables have no direct access at all. Everything goes through functions.
do $$ declare t text; f record; begin
  foreach t in array array['money_settings','money_audit','money_plans','class_earnings','refunds','payout_accounts','withdrawals','community_posts','community_answers','request_offers','course_payments','credit_uses','class_attendance','student_notes','course_reviews','user_interests','strikes','study_sessions','library_items','library_marks','library_reports','helper_misses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'am\_%' or p.proname = any(array[
      'mark_class_delivered','class_feedback','decide_class_problem','stop_course','refund_from_reserve','choose_refund','pay_refund','my_balance',
      'set_payout_number','request_withdrawal','review_withdrawal','pay_withdrawal','admin_money','my_class_money','community_ask','community_answer',
      'community_best','community_hide','community_list','community_thread','send_offer','my_offers','answer_offer','admin_users','set_ban','submit_course_payment','course_payment_queue','review_course_payment','pay_with_credit','join_class','watch_class','set_class_topic','set_student_note','class_page','review_course','course_ratings','set_interests','my_interests','give_strike','study_start','study_ping','my_progress','my_records','library_add','library_shelf','library_course','library_open','library_helpful','library_report','library_remove','library_queue','library_review','library_can_read','library_can_upload','helper_miss','helper_missed'])) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not like 'am\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant execute on function public.community_list(uuid, uuid), public.community_thread(uuid), public.course_ratings(uuid), public.library_shelf(uuid), public.library_course(uuid) to anon;
revoke all on function public.library_can_read_item(uuid, uuid) from public, anon, authenticated;


-- Class and recording links can no longer be read from the table. join_class and watch_class check access first.
do $$ declare cols text; r text; o text := '(paid_classes, kind, topic, services, display_title, trial_classes, split_payment)'; begin
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
    where table_schema = 'public' and table_name = 'class_sessions' and column_name not in ('meeting_url','recording_url');
  foreach r in array array['anon','authenticated'] loop
    if has_any_column_privilege(r, 'public.class_sessions', 'select') then
      execute format('revoke select on public.class_sessions from public, %I', r);
      execute format('revoke select (meeting_url, recording_url) on public.class_sessions from %I', r);
      execute format('grant select (%s) on public.class_sessions to %I', cols, r);
    end if;
    execute format('grant select %s on public.offerings to %I', o, r);
  end loop;
  execute format('grant insert %s, update %s on public.offerings to authenticated', o, o);
end $$;
-- A private shelf for library files. If your project does not allow this step, everything
-- else still installs and people can share written notes; only file uploads stay off.
do $$ begin
  insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('library','library',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists "library read" on storage.objects;
  drop policy if exists "library upload" on storage.objects;
  create policy "library read" on storage.objects for select to authenticated using (bucket_id = 'library' and public.library_can_read(name));
  create policy "library upload" on storage.objects for insert to authenticated with check (bucket_id = 'library' and public.library_can_upload(name));
  update public.money_settings set library_uploads = true;
exception when others then
  update public.money_settings set library_uploads = false;
  raise notice 'Library file uploads are off: %', sqlerrm;
end $$;
notify pgrst, 'reload schema';
commit;

-- The one row you should see at the end.
select 'INSTALLED. You can upload the website now.' as result,
  coalesce((select string_agg(pg_get_indexdef(i.indexrelid), ' | ') from pg_index i where i.indrelid = 'public.offerings'::regclass and i.indisunique and not i.indisprimary), 'none') as course_card_unique_rules,
  (select case when library_uploads then 'on' else 'OFF' end from public.money_settings) as library_file_uploads,
  (select count(*) from pg_trigger where tgname = 'am_enrollment_lock') as enrollment_lock,
  (select string_agg(short_name || ': ' || case when coalesce(jsonb_array_length(case when jsonb_typeof(to_jsonb(email_domains)) = 'array' then to_jsonb(email_domains) end),0) = 0 then 'NO EMAIL DOMAIN SET' else email_domains::text end, ' | ') from public.universities) as campus_emails;
