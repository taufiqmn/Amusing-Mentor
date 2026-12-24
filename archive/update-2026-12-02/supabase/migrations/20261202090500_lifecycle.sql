-- =====================================================================
-- 006 · ENROLMENT LIFECYCLE, TRIALS BY CLASS COUNT, EARNINGS RELEASE
-- =====================================================================

alter table am.enrolments add column if not exists accrued_poisha bigint not null default 0;

-- ==================================================== create enrolment
create or replace function am.create_enrolment(
  p_student uuid, p_plan uuid, p_actor uuid default null
) returns am.enrolments language plpgsql security definer set search_path = am, public as $$
declare
  pl am.course_plans%rowtype; c am.courses%rowtype;
  sp am.profiles%rowtype; e am.enrolments%rowtype;
  v_trial int; v_max int; v_lifetime int; v_percourse int; v_expiry int; v_used int;
begin
  if not am.setting_bool('ops.new_enrolments_enabled') then
    raise exception 'new enrolments are paused' using errcode='22023';
  end if;

  select * into pl from am.course_plans where id = p_plan and active;
  if not found then raise exception 'no such plan' using errcode='22023'; end if;
  select * into c  from am.courses  where id = pl.course_id;
  select * into sp from am.profiles where id = p_student;
  if not found then raise exception 'no such student' using errcode='22023'; end if;
  if sp.status <> 'active' then raise exception 'account is %', sp.status using errcode='22023'; end if;

  if sp.verification_level < am.setting_int('verification.required_level_to_purchase', c.university_id) then
    raise exception 'verification level % required',
      am.setting_int('verification.required_level_to_purchase', c.university_id) using errcode='22023';
  end if;

  -- ---- trial allowance, counted in CLASSES
  v_trial := 0;
  if am.setting_bool('trial.enabled', c.university_id, c.id) then
    v_trial := am.setting_int('trial.classes_default', c.university_id, c.id);
    v_max   := am.setting_int('trial.classes_max',     c.university_id, c.id);
    v_trial := least(v_trial, v_max);

    if am.setting_bool('trial.requires_verified_email', c.university_id)
       and sp.verified_email is null then
      v_trial := 0;
    end if;

    v_percourse := am.setting_int('trial.per_student_per_course', c.university_id, c.id);
    select count(*) into v_used from am.enrolments
     where student_id = p_student and course_id = c.id and trial_classes_allowed > 0;
    if v_used >= v_percourse then v_trial := 0; end if;

    v_lifetime := am.setting_int('trial.lifetime_max_per_student', c.university_id);
    if sp.trials_used >= v_lifetime then v_trial := 0; end if;
  end if;

  v_expiry := am.setting_int('trial.expiry_days', c.university_id, c.id);

  insert into am.enrolments(university_id, course_id, plan_id, student_id, mentor_id,
                            status, total_classes, price, fee_percent,
                            trial_classes_allowed, trial_expires_at)
  values (c.university_id, c.id, pl.id, p_student, pl.mentor_id,
          (case when v_trial > 0 then 'trial' else 'awaiting_payment' end)::am.enrolment_status,
          pl.total_classes, pl.price,
          case when pl.kind = 'group'
               then am.setting_num('pricing.group_class_fee_percent', c.university_id)
               else am.fee_percent_for(pl.mentor_id, c.university_id) end,
          v_trial,
          case when v_expiry > 0 then now() + make_interval(days => v_expiry::int) end)
  returning * into e;

  if v_trial > 0 then
    update am.profiles set trials_used = trials_used + 1 where id = p_student;
  end if;

  perform am.log_admin('enrolment.create','enrolment', e.id, null, to_jsonb(e), null, null, p_actor);
  return e;
end $$;

-- ============================================ admin: grant more trial classes
create or replace function am.grant_trial_classes(
  p_enrolment uuid, p_extra int, p_actor uuid default null, p_reason text default null
) returns am.enrolments language plpgsql security definer set search_path = am, public as $$
declare e am.enrolments%rowtype; v_max int; v_before jsonb;
begin
  select * into e from am.enrolments where id = p_enrolment for update;
  if not found then raise exception 'no such enrolment' using errcode='22023'; end if;
  v_before := to_jsonb(e);
  v_max := am.setting_int('trial.classes_max', e.university_id, e.course_id);

  if e.trial_classes_allowed + p_extra > v_max then
    raise exception 'trial ceiling is % class(es); requested %',
      v_max, e.trial_classes_allowed + p_extra using errcode='22023';
  end if;

  update am.enrolments set trial_classes_allowed = trial_classes_allowed + p_extra
   where id = p_enrolment returning * into e;
  perform am.log_admin('enrolment.grant_trial','enrolment', p_enrolment,
                       v_before, to_jsonb(e), null, p_reason, p_actor);
  return e;
end $$;

-- ==================================================== schedule a class
create or replace function am.schedule_session(
  p_enrolment uuid, p_start timestamptz, p_minutes int default null,
  p_kind am.session_kind default null, p_actor uuid default null
) returns am.sessions language plpgsql security definer set search_path = am, public as $$
declare e am.enrolments%rowtype; s am.sessions%rowtype; v_seq int; v_kind am.session_kind; v_min int;
begin
  select * into e from am.enrolments where id = p_enrolment for update;
  if not found then raise exception 'no such enrolment' using errcode='22023'; end if;
  if e.status in ('cancelled','refunded','suspended') then
    raise exception 'enrolment is %', e.status using errcode='22023';
  end if;

  select coalesce(max(seq),0) + 1 into v_seq from am.sessions where enrolment_id = p_enrolment;

  -- a class is a trial class while trial allowance remains and nothing is paid yet
  v_kind := coalesce(p_kind,
    case when e.trial_classes_used < e.trial_classes_allowed
              and e.status = 'trial' then 'trial'::am.session_kind
         else 'paid'::am.session_kind end);

  if v_kind = 'trial' then
    if e.trial_classes_used >= e.trial_classes_allowed then
      raise exception 'trial classes exhausted (% of %)',
        e.trial_classes_used, e.trial_classes_allowed using errcode='22023';
    end if;
    if e.trial_expires_at is not null and e.trial_expires_at < now() then
      raise exception 'trial expired' using errcode='22023';
    end if;
  else
    if e.status not in ('active','completed') then
      raise exception 'enrolment must be paid before booking a paid class (status %)', e.status
        using errcode='22023';
    end if;
  end if;

  v_min := coalesce(p_minutes, am.setting_int('session.default_duration_minutes', e.university_id));

  insert into am.sessions(enrolment_id, seq, kind, scheduled_start, scheduled_end, scheduled_min)
  values (p_enrolment, v_seq, v_kind, p_start, p_start + make_interval(mins => v_min::int), v_min)
  returning * into s;

  if v_kind = 'trial' then
    update am.enrolments set trial_classes_used = trial_classes_used + 1 where id = p_enrolment;
  end if;

  perform am.log_admin('session.schedule','session', s.id, null, to_jsonb(s), null, null, p_actor);
  return s;
end $$;

-- ================================================== deliver a class
create or replace function am.deliver_session(
  p_session uuid, p_verified_min int, p_actor uuid default null
) returns am.sessions language plpgsql security definer set search_path = am, public as $$
declare s am.sessions%rowtype; e am.enrolments%rowtype; v_pct numeric; v_hours int;
begin
  select * into s from am.sessions where id = p_session for update;
  if not found then raise exception 'no such session' using errcode='22023'; end if;
  if s.state not in ('scheduled','in_progress') then
    raise exception 'session already %', s.state using errcode='22023';
  end if;
  select * into e from am.enrolments where id = s.enrolment_id for update;

  v_pct := am.setting_num('session.min_verified_percent', e.university_id);
  v_hours := am.setting_int('payout.dispute_window_hours', e.university_id, e.course_id);

  if p_verified_min * 100.0 < s.scheduled_min * v_pct then
    update am.sessions set state='no_show_student', verified_min = p_verified_min,
           ended_at = now() where id = p_session returning * into s;
    perform am.log_admin('session.under_delivered','session', p_session, null,
                         jsonb_build_object('verified_min', p_verified_min), null, null, p_actor);
    return s;
  end if;

  update am.sessions
     set state='delivered', verified_min = p_verified_min, delivered_at = now(),
         ended_at = coalesce(ended_at, now()),
         dispute_closes_at = now() + make_interval(hours => v_hours::int)
   where id = p_session returning * into s;

  update am.enrolments set classes_delivered = classes_delivered + 1 where id = e.id;
  perform am.log_admin('session.deliver','session', p_session, null, to_jsonb(s), null, null, p_actor);
  return s;
end $$;

create or replace function am.confirm_session(p_session uuid, p_actor uuid default null)
returns am.sessions language plpgsql security definer set search_path = am, public as $$
declare s am.sessions%rowtype;
begin
  update am.sessions set state='confirmed', confirmed_at = now(), dispute_closes_at = now()
   where id = p_session and state = 'delivered' returning * into s;
  if not found then raise exception 'session is not awaiting confirmation' using errcode='22023'; end if;
  perform am.settle_session(p_session, p_actor);
  return s;
end $$;

-- ====================================== accrue + release for one class
create or replace function am.settle_session(p_session uuid, p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = am, public as $$
declare
  s am.sessions%rowtype; e am.enrolments%rowtype;
  v_mode text; v_pct numeric; v_hold_classes int;
  v_price bigint; v_settled int; v_target bigint; v_accrual bigint;
  v_escrow bigint; v_fee bigint; v_tutor bigint;
  v_release bigint; v_hold bigint; v_pending bigint; v_trial_pay bigint;
  v_txn uuid; v_rel uuid;
begin
  select * into s from am.sessions where id = p_session for update;
  if not found then raise exception 'no such session' using errcode='22023'; end if;
  if s.earnings_settled then return jsonb_build_object('already_settled', true); end if;
  if s.state not in ('delivered','confirmed') then
    return jsonb_build_object('skipped', true, 'state', s.state);
  end if;

  select * into e from am.enrolments where id = s.enrolment_id for update;

  -- ---------------------------------------------------- trial class
  if s.kind = 'trial' then
    v_trial_pay := am.setting_int('trial.mentor_pay_per_trial_class', e.university_id, e.course_id)::bigint * 100;
    if v_trial_pay > 0 then
      v_txn := am.post_txn('trial_mentor_pay',
        jsonb_build_array(
          jsonb_build_object('account','platform_expense','amount', -v_trial_pay),
          jsonb_build_object('account','tutor_available','owner', e.mentor_id,
                             'amount', v_trial_pay, 'enrolment', e.id)),
        e.id, s.id, 'trial class pay', p_actor);
    end if;
    update am.sessions set earnings_settled = true where id = p_session;
    return jsonb_build_object('trial', true, 'mentor_paid_poisha', coalesce(v_trial_pay,0));
  end if;

  -- ------------------------------------------- paid class: accrual
  v_price := e.price::bigint * 100;
  select count(*) into v_settled from am.sessions
   where enrolment_id = e.id and earnings_settled and kind <> 'trial';
  v_settled := v_settled + 1;

  if v_settled >= e.total_classes then
    v_target := v_price;                                  -- last class takes the remainder
  else
    v_target := (v_price * v_settled) / e.total_classes;  -- integer division, no leakage
  end if;

  v_accrual := v_target - e.accrued_poisha;
  v_escrow  := am.balance('escrow', null, e.id);
  if v_accrual > v_escrow then v_accrual := v_escrow; end if;   -- never outrun what was paid

  if v_accrual > 0 then
    v_fee   := round(v_accrual * e.fee_percent / 100.0);
    v_tutor := v_accrual - v_fee;

    v_txn := am.post_txn('earning_accrual',
      jsonb_build_array(
        jsonb_build_object('account','escrow','amount', -v_accrual, 'enrolment', e.id),
        jsonb_build_object('account','tutor_pending','owner', e.mentor_id,
                           'amount', v_tutor, 'enrolment', e.id),
        jsonb_build_object('account','platform_revenue','amount', v_fee, 'enrolment', e.id)),
      e.id, s.id, 'class ' || s.seq || ' earnings', p_actor);

    update am.enrolments set accrued_poisha = accrued_poisha + v_accrual where id = e.id;
  else
    v_tutor := 0; v_fee := 0;
  end if;

  -- ------------------------------------------------------- release
  v_mode := am.setting_text('payout.release_mode', e.university_id, e.course_id);
  v_pct  := am.setting_num('payout.fractional_release_percent', e.university_id, e.course_id);
  v_hold_classes := am.setting_int('payout.rolling_hold_classes', e.university_id, e.course_id);

  v_release := case v_mode
                 when 'on_completion' then 0
                 when 'fractional'    then v_tutor
                 when 'hybrid'        then round(v_tutor * v_pct / 100.0)
                 else 0 end;

  if v_release > 0 and am.setting_bool('payout.auto_release_enabled', e.university_id) then
    -- keep a rolling hold of N classes' tutor share while the course is live
    v_hold := round( (v_price / e.total_classes) * v_hold_classes
                     * (100 - e.fee_percent) / 100.0 );
    v_pending := am.balance('tutor_pending', e.mentor_id, e.id);
    v_release := least(v_release, greatest(v_pending - v_hold, 0));

    if v_release > 0 then
      v_rel := am.post_txn('earning_release',
        jsonb_build_array(
          jsonb_build_object('account','tutor_pending','owner', e.mentor_id,
                             'amount', -v_release, 'enrolment', e.id),
          jsonb_build_object('account','tutor_available','owner', e.mentor_id,
                             'amount', v_release, 'enrolment', e.id)),
        e.id, s.id, v_mode || ' release', p_actor);
    end if;
  else
    v_release := 0;
  end if;

  update am.sessions set earnings_settled = true where id = p_session;
  update am.profiles set completed_sessions = completed_sessions + 1 where id = e.mentor_id;

  -- auto-complete the course once every class is settled
  if v_settled >= e.total_classes then
    perform am.complete_enrolment(e.id, p_actor, 'all classes delivered');
  end if;

  return jsonb_build_object(
    'accrued_poisha', coalesce(v_accrual,0), 'tutor_poisha', v_tutor,
    'platform_poisha', v_fee, 'released_poisha', v_release, 'mode', v_mode);
end $$;

-- ================================= settle everything past its dispute window
create or replace function am.settle_due() returns jsonb
language plpgsql security definer set search_path = am, public as $$
declare r record; n int := 0; v jsonb;
begin
  for r in select id from am.sessions
            where state = 'delivered' and not earnings_settled
              and dispute_closes_at is not null and dispute_closes_at <= now()
            order by dispute_closes_at loop
    v := am.settle_session(r.id, null);
    update am.sessions set state = 'confirmed', confirmed_at = now()
     where id = r.id and state = 'delivered';
    n := n + 1;
  end loop;
  return jsonb_build_object('settled', n);
end $$;

-- ============================================= complete the course
create or replace function am.complete_enrolment(
  p_enrolment uuid, p_actor uuid default null, p_reason text default null
) returns jsonb language plpgsql security definer set search_path = am, public as $$
declare e am.enrolments%rowtype; v_pending bigint; v_txn uuid;
begin
  select * into e from am.enrolments where id = p_enrolment for update;
  if not found then raise exception 'no such enrolment' using errcode='22023'; end if;
  if e.status = 'completed' then return jsonb_build_object('already_completed', true); end if;

  v_pending := am.balance('tutor_pending', e.mentor_id, e.id);
  if v_pending > 0 then
    v_txn := am.post_txn('completion_release',
      jsonb_build_array(
        jsonb_build_object('account','tutor_pending','owner', e.mentor_id,
                           'amount', -v_pending, 'enrolment', e.id),
        jsonb_build_object('account','tutor_available','owner', e.mentor_id,
                           'amount', v_pending, 'enrolment', e.id)),
      e.id, null, 'course completed: release held earnings', p_actor);
  end if;

  update am.enrolments set status='completed', completed_at = now() where id = p_enrolment;
  perform am.sweep_residual_escrow(p_enrolment, p_actor);
  perform am.log_admin('enrolment.complete','enrolment', p_enrolment, null,
                       jsonb_build_object('released_poisha', v_pending), v_pending, p_reason, p_actor);
  return jsonb_build_object('completed', true, 'released_poisha', v_pending);
end $$;
