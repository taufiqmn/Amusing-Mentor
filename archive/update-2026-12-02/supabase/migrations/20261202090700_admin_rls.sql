-- =====================================================================
-- 008 · ADMIN VIEWS, RPC SURFACE, ROW-LEVEL SECURITY
-- =====================================================================

create or replace function am.is_admin(p_user uuid default null)
returns boolean language sql stable security definer set search_path = am, public as $$
  select exists (select 1 from am.profiles
                  where id = coalesce(p_user, auth.uid())
                    and role in ('admin','owner') and status = 'active')
$$;

create or replace function am.is_staff(p_user uuid default null)
returns boolean language sql stable security definer set search_path = am, public as $$
  select exists (select 1 from am.profiles
                  where id = coalesce(p_user, auth.uid())
                    and role in ('moderator','admin','owner') and status = 'active')
$$;

-- ============================================================ QUEUES
create or replace view am.v_payment_queue as
select p.id, p.state, p.trxid_norm, p.amount, p.sender_msisdn, p.claimed_at,
       p.created_at, p.provisional_until, p.checks,
       (select count(*) from jsonb_each(p.checks) e where (e.value->>'ok')::boolean) as checks_passed,
       (select count(*) from jsonb_each(p.checks)) as checks_total,
       sp.display_name as student_name, sp.id as student_id,
       c.code as course_code, u.slug as university,
       e.id as enrolment_id, e.price as package_price,
       inv.amount as invoice_amount,
       exists(select 1 from am.received_payments rp where rp.trxid_norm = p.trxid_norm) as statement_matched
  from am.payments p
  join am.enrolments e  on e.id = p.enrolment_id
  join am.invoices inv  on inv.id = p.invoice_id
  join am.profiles sp   on sp.id = p.payer_id
  join am.courses c     on c.id = e.course_id
  join am.universities u on u.id = e.university_id;

create or replace view am.v_cashout_queue as
select cr.id, cr.state, cr.amount_poisha, (cr.amount_poisha/100.0)::numeric(12,2) as amount_bdt,
       cr.destination, cr.method, cr.requested_at, cr.approved_by, cr.approved_at,
       cr.paid_at, cr.provider_trxid,
       m.display_name as mentor_name, m.id as mentor_id, m.payout_msisdn,
       m.completed_sessions, u.slug as university,
       w.available, w.available_now, w.pending
  from am.cashout_requests cr
  join am.profiles m on m.id = cr.mentor_id
  left join am.universities u on u.id = m.university_id
  cross join lateral am.wallet(cr.mentor_id) w;

create or replace view am.v_refund_queue as
select r.id, r.state, r.amount_poisha, (r.amount_poisha/100.0)::numeric(12,2) as amount_bdt,
       r.reason, r.category, r.as_credit, r.source_policy, r.breakdown,
       r.created_at, r.approved_by, r.second_approver, r.executed_at,
       sp.display_name as student_name, mp.display_name as mentor_name,
       c.code as course_code, u.slug as university,
       e.id as enrolment_id, e.classes_delivered, e.total_classes, e.price,
       am.balance('escrow', null, e.id) as escrow_poisha
  from am.refunds r
  join am.enrolments e   on e.id = r.enrolment_id
  join am.profiles sp    on sp.id = r.student_id
  join am.profiles mp    on mp.id = e.mentor_id
  join am.courses c      on c.id = e.course_id
  join am.universities u on u.id = e.university_id;

create or replace view am.v_enrolments as
select e.id, e.status, e.price, e.fee_percent, e.total_classes, e.classes_delivered,
       e.trial_classes_allowed, e.trial_classes_used, e.trial_expires_at,
       (e.accrued_poisha/100.0)::numeric(12,2) as accrued_bdt,
       e.created_at, e.completed_at,
       sp.display_name as student_name, sp.id as student_id,
       mp.display_name as mentor_name,  mp.id as mentor_id,
       c.code as course_code, c.title as course_title, u.slug as university,
       am.balance('escrow', null, e.id) as escrow_poisha,
       am.balance('tutor_pending',   e.mentor_id, e.id) as mentor_pending_poisha,
       am.balance('tutor_available', e.mentor_id, e.id) as mentor_released_poisha,
       (select count(*) from am.sessions s where s.enrolment_id = e.id) as sessions_total,
       (select count(*) from am.sessions s where s.enrolment_id = e.id
         and s.state in ('delivered','confirmed')) as sessions_delivered
  from am.enrolments e
  join am.profiles sp    on sp.id = e.student_id
  join am.profiles mp    on mp.id = e.mentor_id
  join am.courses c      on c.id = e.course_id
  join am.universities u on u.id = e.university_id;

create or replace view am.v_mentor_wallets as
select m.id as mentor_id, m.display_name, m.payout_msisdn, m.completed_sessions,
       u.slug as university, w.*,
       (w.available_now/100.0)::numeric(12,2) as available_now_bdt,
       am.available_for_cashout(m.id) as withdrawable_poisha
  from am.profiles m
  left join am.universities u on u.id = m.university_id
  cross join lateral am.wallet(m.id) w
 where m.role = 'mentor';

-- ===================================================== DASHBOARD KPIs
create or replace view am.v_dashboard as
select
  (select count(*) from am.payments where state in ('submitted','under_review','flagged')) as payments_awaiting,
  (select count(*) from am.payments where state = 'provisional') as payments_provisional,
  (select count(*) from am.cashout_requests where state = 'requested') as cashouts_awaiting,
  (select count(*) from am.cashout_requests where state = 'approved') as cashouts_to_pay,
  (select count(*) from am.refunds where state in ('requested','under_review')) as refunds_awaiting,
  (select count(*) from am.enrolments where status = 'active') as enrolments_active,
  (select count(*) from am.enrolments where status = 'trial')  as enrolments_trial,
  (select count(*) from am.sessions
    where state = 'delivered' and not earnings_settled) as sessions_awaiting_settlement,
  (select coalesce(sum(amount),0) from am.payments
    where state = 'verified' and reviewed_at::date = current_date) as received_today_bdt,
  am.setting_int('payment.daily_receive_cap') as daily_cap_bdt,
  (select coalesce(sum(amount_poisha),0) from am.cashout_requests
    where state in ('requested','approved')) as cashout_liability_poisha,
  am.balance('escrow')           as escrow_poisha,
  am.balance('tutor_pending')    as mentor_pending_poisha,
  am.balance('tutor_available')  as mentor_available_poisha,
  am.balance('platform_revenue') as platform_revenue_poisha,
  (select count(*) from am.profiles where role='mentor' and status='active') as mentors_active;

-- daily receipts against the bKash cap
create or replace view am.v_daily_receipts as
select reviewed_at::date as day,
       count(*) as payments,
       sum(amount) as total_bdt,
       am.setting_int('payment.daily_receive_cap') as cap_bdt,
       sum(amount) >= am.setting_int('payment.daily_receive_cap') as cap_hit
  from am.payments where state = 'verified' and reviewed_at is not null
 group by 1 order by 1 desc;

-- ===================================================== RLS
do $$
declare tbl text;
begin
  foreach tbl in array array[
    'universities','profiles','courses','course_plans','enrolments','sessions',
    'invoices','payments','received_payments','ledger_txns','ledger_entries',
    'cashout_requests','refunds','admin_actions','settings','setting_values','setting_history'
  ] loop
    execute format('alter table am.%I enable row level security', tbl);
    execute format('alter table am.%I force row level security', tbl);
  end loop;
end $$;

-- staff see everything, in every table
do $$
declare tbl text;
begin
  foreach tbl in array array[
    'universities','profiles','courses','course_plans','enrolments','sessions',
    'invoices','payments','received_payments','ledger_txns','ledger_entries',
    'cashout_requests','refunds','admin_actions','settings','setting_values','setting_history'
  ] loop
    execute format($f$
      drop policy if exists %1$s_staff_all on am.%1$I;
      create policy %1$s_staff_all on am.%1$I for select using (am.is_staff());
    $f$, tbl);
  end loop;
end $$;

-- admins may write the things admins write
drop policy if exists setting_values_admin_write on am.setting_values;
create policy setting_values_admin_write on am.setting_values
  for all using (am.is_admin()) with check (am.is_admin());

-- students and mentors see their own rows
drop policy if exists enrolments_own on am.enrolments;
create policy enrolments_own on am.enrolments for select
  using (student_id = auth.uid() or mentor_id = auth.uid());

drop policy if exists sessions_own on am.sessions;
create policy sessions_own on am.sessions for select
  using (exists (select 1 from am.enrolments e where e.id = sessions.enrolment_id
                  and (e.student_id = auth.uid() or e.mentor_id = auth.uid())));

drop policy if exists payments_own on am.payments;
create policy payments_own on am.payments for select using (payer_id = auth.uid());

drop policy if exists invoices_own on am.invoices;
create policy invoices_own on am.invoices for select
  using (exists (select 1 from am.enrolments e where e.id = invoices.enrolment_id
                  and e.student_id = auth.uid()));

drop policy if exists cashouts_own on am.cashout_requests;
create policy cashouts_own on am.cashout_requests for select using (mentor_id = auth.uid());

drop policy if exists refunds_own on am.refunds;
create policy refunds_own on am.refunds for select using (student_id = auth.uid());

-- a mentor may read their own ledger entries; nobody may write the ledger directly
drop policy if exists ledger_own on am.ledger_entries;
create policy ledger_own on am.ledger_entries for select using (owner_id = auth.uid());

drop policy if exists profiles_self on am.profiles;
create policy profiles_self on am.profiles for select using (id = auth.uid());

-- the settings catalogue is readable by any signed-in user so the app can
-- respect feature flags; the *values* stay admin-only above.
drop policy if exists settings_read_all on am.settings;
create policy settings_read_all on am.settings for select using (auth.uid() is not null);

-- public directory
drop policy if exists universities_public on am.universities;
create policy universities_public on am.universities for select using (active);
drop policy if exists courses_public on am.courses;
create policy courses_public on am.courses for select using (active);
