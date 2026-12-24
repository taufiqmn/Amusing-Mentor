-- =====================================================================
-- 007 · CASH-OUT AND REFUNDS
-- =====================================================================

do $$ begin create type am.cashout_state as enum
  ('requested','approved','paid','rejected','cancelled','failed');
exception when duplicate_object then null; end $$;
do $$ begin create type am.refund_state as enum
  ('requested','under_review','approved','executed','rejected','cancelled');
exception when duplicate_object then null; end $$;

create table if not exists am.cashout_requests (
  id            uuid primary key default gen_random_uuid(),
  mentor_id     uuid not null references am.profiles(id),
  amount_poisha bigint not null check (amount_poisha > 0),
  state         am.cashout_state not null default 'requested',
  method        text not null default 'bkash',
  destination   text,
  requested_at  timestamptz not null default now(),
  approved_by   uuid, approved_at timestamptz,
  paid_by       uuid, paid_at timestamptz,
  provider_trxid text,
  ledger_txn_id uuid references am.ledger_txns(id),
  note          text
);
create index if not exists cashout_state_idx on am.cashout_requests(state, requested_at);
create index if not exists cashout_mentor_idx on am.cashout_requests(mentor_id, requested_at desc);

create table if not exists am.refunds (
  id            uuid primary key default gen_random_uuid(),
  enrolment_id  uuid not null references am.enrolments(id),
  student_id    uuid not null references am.profiles(id),
  amount_poisha bigint not null check (amount_poisha > 0),
  as_credit     boolean not null default false,
  source_policy text not null,
  reason        text not null,
  category      text,
  state         am.refund_state not null default 'requested',
  requested_by  uuid,
  approved_by   uuid, approved_at timestamptz,
  second_approver uuid,
  executed_at   timestamptz,
  ledger_txn_id uuid references am.ledger_txns(id),
  breakdown     jsonb,
  note          text,
  created_at    timestamptz not null default now()
);
create index if not exists refunds_state_idx on am.refunds(state, created_at);

-- ============================================ what a mentor may withdraw
create or replace function am.available_for_cashout(p_mentor uuid)
returns bigint language plpgsql stable as $$
declare v_now bigint; v_locked bigint;
begin
  select available_now into v_now from am.wallet(p_mentor);
  select coalesce(sum(amount_poisha),0) into v_locked
    from am.cashout_requests
   where mentor_id = p_mentor and state in ('requested','approved');
  return greatest(v_now - v_locked, 0);
end $$;

-- ==================================================== request cash-out
create or replace function am.request_cashout(
  p_mentor uuid, p_amount_bdt int, p_destination text default null
) returns am.cashout_requests language plpgsql security definer set search_path = am, public as $$
declare
  c am.cashout_requests%rowtype; pr am.profiles%rowtype;
  v_amt bigint; v_avail bigint; v_min int; v_first boolean;
  v_today bigint; v_last timestamptz; v_cool int;
begin
  select * into pr from am.profiles where id = p_mentor;
  if not found then raise exception 'no such mentor' using errcode='22023'; end if;
  if pr.status <> 'active' then raise exception 'account is %', pr.status using errcode='22023'; end if;

  v_amt := p_amount_bdt::bigint * 100;
  v_avail := am.available_for_cashout(p_mentor);

  v_first := not exists (select 1 from am.cashout_requests
                          where mentor_id = p_mentor and state = 'paid');
  v_min := case when v_first
                then am.setting_int('payout.min_cashout_first', pr.university_id)
                else am.setting_int('payout.min_cashout', pr.university_id) end;

  if v_amt < v_min::bigint * 100 then
    raise exception 'minimum cash-out is % BDT', v_min using errcode='22023';
  end if;
  if v_amt > v_avail then
    raise exception 'only % BDT available to withdraw', (v_avail / 100.0)::numeric(12,2)
      using errcode='22023';
  end if;

  select coalesce(sum(amount_poisha),0) into v_today from am.cashout_requests
   where mentor_id = p_mentor and state in ('approved','paid','requested')
     and requested_at > now() - interval '24 hours';
  if v_today + v_amt > am.setting_int('payout.max_cashout_per_day', pr.university_id)::bigint * 100 then
    raise exception 'daily cash-out cap reached' using errcode='22023';
  end if;

  v_cool := am.setting_int('payout.cashout_cooldown_hours', pr.university_id);
  select max(requested_at) into v_last from am.cashout_requests where mentor_id = p_mentor;
  if v_last is not null and v_last > now() - make_interval(hours => v_cool::int) then
    raise exception 'please wait % hour(s) between cash-out requests', v_cool using errcode='22023';
  end if;

  insert into am.cashout_requests(mentor_id, amount_poisha, destination,
                                  method, state)
  values (p_mentor, v_amt, coalesce(p_destination, pr.payout_msisdn),
          am.setting_text('payout.method', pr.university_id),
          case when v_amt <= am.setting_int('payout.cashout_auto_approve_below', pr.university_id)::bigint * 100
                    and am.setting_int('payout.cashout_auto_approve_below', pr.university_id) > 0
               then 'approved'::am.cashout_state else 'requested'::am.cashout_state end)
  returning * into c;

  perform am.log_admin('cashout.request','cashout', c.id, null, to_jsonb(c), v_amt, null, p_mentor);
  return c;
end $$;

create or replace function am.approve_cashout(
  p_id uuid, p_actor uuid default null, p_note text default null
) returns am.cashout_requests language plpgsql security definer set search_path = am, public as $$
declare c am.cashout_requests%rowtype;
begin
  update am.cashout_requests set state='approved', approved_by = coalesce(p_actor, auth.uid()),
         approved_at = now(), note = p_note
   where id = p_id and state = 'requested' returning * into c;
  if not found then raise exception 'cash-out is not awaiting approval' using errcode='22023'; end if;
  perform am.log_admin('cashout.approve','cashout', p_id, null, to_jsonb(c), c.amount_poisha, p_note, p_actor);
  return c;
end $$;

-- ===================================== mark paid: money actually leaves
create or replace function am.mark_cashout_paid(
  p_id uuid, p_provider_trxid text, p_actor uuid default null
) returns am.cashout_requests language plpgsql security definer set search_path = am, public as $$
declare c am.cashout_requests%rowtype; v_txn uuid; v_avail bigint;
begin
  select * into c from am.cashout_requests where id = p_id for update;
  if not found then raise exception 'no such cash-out' using errcode='22023'; end if;
  if c.state <> 'approved' then raise exception 'cash-out is %', c.state using errcode='22023'; end if;

  -- segregation of duties: whoever approved it may not also release it
  if am.setting_bool('ops.segregation_of_duties')
     and c.approved_by is not null
     and c.approved_by = coalesce(p_actor, auth.uid()) then
    raise exception 'segregation of duties: the approver cannot also release this payout'
      using errcode='42501';
  end if;

  v_avail := am.balance('tutor_available', c.mentor_id);
  if v_avail < c.amount_poisha then
    raise exception 'mentor balance moved: % available, % requested', v_avail, c.amount_poisha
      using errcode='23514';
  end if;

  v_txn := am.post_txn('cashout_paid',
    jsonb_build_array(
      jsonb_build_object('account','tutor_available','owner', c.mentor_id, 'amount', -c.amount_poisha),
      jsonb_build_object('account','external','amount', c.amount_poisha)),
    null, null, 'cash-out ' || coalesce(p_provider_trxid,''), p_actor);

  update am.cashout_requests
     set state='paid', paid_by = coalesce(p_actor, auth.uid()), paid_at = now(),
         provider_trxid = p_provider_trxid, ledger_txn_id = v_txn
   where id = p_id returning * into c;

  perform am.log_admin('cashout.paid','cashout', p_id, null, to_jsonb(c), c.amount_poisha, null, p_actor);
  return c;
end $$;

create or replace function am.reject_cashout(
  p_id uuid, p_reason text, p_actor uuid default null
) returns am.cashout_requests language plpgsql security definer set search_path = am, public as $$
declare c am.cashout_requests%rowtype;
begin
  update am.cashout_requests set state='rejected', note = p_reason,
         approved_by = coalesce(p_actor, auth.uid()), approved_at = now()
   where id = p_id and state in ('requested','approved') returning * into c;
  if not found then raise exception 'cash-out cannot be rejected from its current state' using errcode='22023'; end if;
  perform am.log_admin('cashout.reject','cashout', p_id, null, to_jsonb(c), c.amount_poisha, p_reason, p_actor);
  return c;
end $$;

-- =========================================================== REFUNDS
create or replace function am.request_refund(
  p_enrolment uuid, p_amount_bdt int, p_reason text,
  p_category text default 'quality', p_as_credit boolean default null,
  p_actor uuid default null
) returns am.refunds language plpgsql security definer set search_path = am, public as $$
declare e am.enrolments%rowtype; r am.refunds%rowtype; v_amt bigint; v_max bigint; v_auto int;
begin
  if not am.setting_bool('refund.enabled') then
    raise exception 'refunds are disabled' using errcode='22023';
  end if;
  select * into e from am.enrolments where id = p_enrolment;
  if not found then raise exception 'no such enrolment' using errcode='22023'; end if;

  v_amt := p_amount_bdt::bigint * 100;

  -- cap: never refund more than was actually paid in, less refunds already made
  v_max := coalesce((select sum(p.amount)::bigint * 100 from am.payments p
                      where p.enrolment_id = e.id and p.state = 'verified'), 0)
         - coalesce((select sum(amount_poisha) from am.refunds
                      where enrolment_id = e.id and state in ('approved','executed')), 0);
  if v_amt > v_max then
    raise exception 'refundable amount is % BDT', (v_max / 100.0)::numeric(12,2) using errcode='22023';
  end if;

  insert into am.refunds(enrolment_id, student_id, amount_poisha, as_credit,
                         source_policy, reason, category, requested_by)
  values (p_enrolment, e.student_id, v_amt,
          coalesce(p_as_credit, am.setting_bool('refund.as_credit_default', e.university_id)),
          am.setting_text('refund.default_source', e.university_id),
          p_reason, p_category, coalesce(p_actor, auth.uid()))
  returning * into r;

  v_auto := am.setting_int('refund.auto_approve_below', e.university_id);
  if v_auto > 0 and v_amt <= v_auto::bigint * 100 then
    r := am.approve_refund(r.id, p_actor, 'auto-approved under threshold');
  end if;

  perform am.log_admin('refund.request','refund', r.id, null, to_jsonb(r), v_amt, p_reason, p_actor);
  return r;
end $$;

create or replace function am.approve_refund(
  p_id uuid, p_actor uuid default null, p_note text default null
) returns am.refunds language plpgsql security definer set search_path = am, public as $$
declare r am.refunds%rowtype; e am.enrolments%rowtype; v_second int;
begin
  select * into r from am.refunds where id = p_id for update;
  if not found then raise exception 'no such refund' using errcode='22023'; end if;
  if r.state in ('executed','rejected','cancelled') then
    raise exception 'refund is %', r.state using errcode='22023';
  end if;
  select * into e from am.enrolments where id = r.enrolment_id;

  v_second := am.setting_int('refund.second_approver_above', e.university_id);
  if v_second > 0 and r.amount_poisha > v_second::bigint * 100 then
    if r.approved_by is null then
      update am.refunds set state='under_review', approved_by = coalesce(p_actor, auth.uid()),
             approved_at = now(), note = p_note
       where id = p_id returning * into r;
      perform am.log_admin('refund.first_approval','refund', p_id, null, to_jsonb(r),
                           r.amount_poisha, p_note, p_actor);
      return r;
    elsif r.approved_by = coalesce(p_actor, auth.uid()) then
      raise exception 'this refund needs a second, different approver' using errcode='42501';
    else
      update am.refunds set second_approver = coalesce(p_actor, auth.uid()) where id = p_id;
    end if;
  else
    update am.refunds set approved_by = coalesce(p_actor, auth.uid()), approved_at = now()
     where id = p_id;
  end if;

  update am.refunds set state='approved' where id = p_id returning * into r;
  perform am.log_admin('refund.approve','refund', p_id, null, to_jsonb(r), r.amount_poisha, p_note, p_actor);
  return am.execute_refund(p_id, p_actor);
end $$;

-- ============================ execute: take from escrow, then claw back
create or replace function am.execute_refund(p_id uuid, p_actor uuid default null)
returns am.refunds language plpgsql security definer set search_path = am, public as $$
declare
  r am.refunds%rowtype; e am.enrolments%rowtype;
  v_left bigint; v_take bigint; v_entries jsonb := '[]'::jsonb; v_bd jsonb := '{}'::jsonb;
  v_escrow bigint; v_pending bigint; v_available bigint; v_txn uuid; v_policy text;
begin
  select * into r from am.refunds where id = p_id for update;
  if r.state <> 'approved' then raise exception 'refund is not approved' using errcode='22023'; end if;
  select * into e from am.enrolments where id = r.enrolment_id for update;

  v_left := r.amount_poisha;
  v_policy := r.source_policy;

  -- 1. unreleased escrow for this enrolment
  v_escrow := am.balance('escrow', null, e.id);
  if v_escrow > 0 and v_left > 0 then
    v_take := least(v_escrow, v_left);
    v_entries := v_entries || jsonb_build_object(
      'account','escrow','amount', -v_take, 'enrolment', e.id);
    v_bd := v_bd || jsonb_build_object('escrow', v_take);
    v_left := v_left - v_take;
  end if;

  -- 2. mentor's held (not yet withdrawable) earnings
  if v_left > 0 and v_policy in ('escrow_then_pending','escrow_then_available') then
    v_pending := am.balance('tutor_pending', e.mentor_id, e.id);
    if v_pending > 0 then
      v_take := least(v_pending, v_left);
      v_entries := v_entries || jsonb_build_object(
        'account','tutor_pending','owner', e.mentor_id, 'amount', -v_take, 'enrolment', e.id);
      v_bd := v_bd || jsonb_build_object('tutor_pending', v_take);
      v_left := v_left - v_take;
    end if;
  end if;

  -- 3. mentor's withdrawable balance
  if v_left > 0 and v_policy = 'escrow_then_available' then
    v_available := am.balance('tutor_available', e.mentor_id);
    if v_available > 0 then
      v_take := least(v_available, v_left);
      v_entries := v_entries || jsonb_build_object(
        'account','tutor_available','owner', e.mentor_id, 'amount', -v_take, 'enrolment', e.id);
      v_bd := v_bd || jsonb_build_object('tutor_available', v_take);
      v_left := v_left - v_take;
    end if;
  end if;

  -- 4. platform absorbs the rest
  if v_left > 0 then
    v_entries := v_entries || jsonb_build_object(
      'account','platform_revenue','amount', -v_left, 'enrolment', e.id);
    v_bd := v_bd || jsonb_build_object('platform_revenue', v_left);
    v_left := 0;
  end if;

  -- destination
  if r.as_credit then
    v_entries := v_entries || jsonb_build_object(
      'account','student_credit','owner', r.student_id, 'amount', r.amount_poisha);
  else
    v_entries := v_entries || jsonb_build_object('account','external','amount', r.amount_poisha);
  end if;

  v_txn := am.post_txn(
           (case when r.as_credit then 'refund_as_credit' else 'refund_out' end)::am.txn_kind,
           v_entries, e.id, null::uuid, 'refund: ' || r.reason, p_actor);

  update am.refunds set state='executed', executed_at = now(),
         ledger_txn_id = v_txn, breakdown = v_bd
   where id = p_id returning * into r;

  if r.amount_poisha >= (e.price::bigint * 100) then
    update am.enrolments set status='refunded' where id = e.id;
  end if;

  perform am.log_admin('refund.execute','refund', p_id, null,
                       jsonb_build_object('txn', v_txn, 'breakdown', v_bd),
                       r.amount_poisha, null, p_actor);
  return r;
end $$;

create or replace function am.reject_refund(p_id uuid, p_reason text, p_actor uuid default null)
returns am.refunds language plpgsql security definer set search_path = am, public as $$
declare r am.refunds%rowtype;
begin
  update am.refunds set state='rejected', note = p_reason,
         approved_by = coalesce(p_actor, auth.uid()), approved_at = now()
   where id = p_id and state in ('requested','under_review','approved') returning * into r;
  if not found then raise exception 'refund cannot be rejected from its current state' using errcode='22023'; end if;
  perform am.log_admin('refund.reject','refund', p_id, null, to_jsonb(r), r.amount_poisha, p_reason, p_actor);
  return r;
end $$;


-- =====================================================================
-- 007b · RESIDUAL ESCROW SWEEP
-- The unique-amount suffix on invoices means a student can overpay by a
-- few taka. That surplus must not sit in escrow forever.
-- =====================================================================
insert into am.settings
  (key, category, label, description, value_type, default_value,
   enum_options, scopable, sort_order)
values
('pricing.invoice_surplus_destination','pricing','Where invoice surplus goes',
 'The unique-amount suffix makes students pay a few taka over the package price. At course completion that surplus is swept here.',
 'enum','"student_credit"','["platform_revenue","student_credit"]', true, 140)
on conflict (key) do update set description = excluded.description;

create or replace function am.sweep_residual_escrow(p_enrolment uuid, p_actor uuid default null)
returns bigint language plpgsql security definer set search_path = am, public as $$
declare e am.enrolments%rowtype; v_left bigint; v_dest text;
begin
  select * into e from am.enrolments where id = p_enrolment for update;
  v_left := am.balance('escrow', null, p_enrolment);
  if v_left <= 0 then return 0; end if;

  v_dest := am.setting_text('pricing.invoice_surplus_destination', e.university_id);

  perform am.post_txn('adjustment',
    jsonb_build_array(
      jsonb_build_object('account','escrow','amount', -v_left, 'enrolment', p_enrolment),
      case when v_dest = 'student_credit'
           then jsonb_build_object('account','student_credit','owner', e.student_id,
                                   'amount', v_left, 'enrolment', p_enrolment)
           else jsonb_build_object('account','platform_revenue','amount', v_left,
                                   'enrolment', p_enrolment) end),
    p_enrolment, null::uuid, 'residual escrow swept to ' || v_dest, p_actor);

  perform am.log_admin('enrolment.sweep_residual','enrolment', p_enrolment, null,
                       jsonb_build_object('destination', v_dest), v_left, null, p_actor);
  return v_left;
end $$;
