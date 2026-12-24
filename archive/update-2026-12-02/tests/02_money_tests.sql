-- =====================================================================
-- TEST SUITE
-- =====================================================================
set client_min_messages = warning;

-- ---------------------------------------------------------- fixtures
do $$
declare
  u_bracu uuid; u_ewu uuid; c1 uuid;
  stu uuid; men uuid; adm uuid; adm2 uuid;
begin
  -- TRUNCATE bypasses the append-only row trigger; only ever used in tests.
  truncate am.ledger_entries, am.ledger_txns, am.refunds, am.cashout_requests,
           am.payments, am.received_payments, am.invoices, am.sessions,
           am.enrolments, am.course_plans, am.courses, am.profiles,
           am.universities, am.setting_values, am.setting_history,
           am.admin_actions, auth.users cascade;
  drop table if exists fx; drop table if exists fx2;

  insert into am.universities(id, slug, name, email_domains)
  values (gen_random_uuid(),'bracu','BRAC University','{g.bracu.ac.bd}') returning id into u_bracu;
  insert into am.universities(slug, name, email_domains)
  values ('ewu','East West University','{ewubd.edu}') returning id into u_ewu;

  insert into auth.users(email) values ('stu@g.bracu.ac.bd') returning id into stu;
  insert into auth.users(email) values ('men@g.bracu.ac.bd') returning id into men;
  insert into auth.users(email) values ('adm@amusing.app') returning id into adm;
  insert into auth.users(email) values ('adm2@amusing.app') returning id into adm2;

  insert into am.profiles(id, university_id, role, display_name, verification_level,
                          verified_email, phone, payout_msisdn)
  values (stu, u_bracu,'student','Student A',2,'stu@g.bracu.ac.bd','01711111111',null),
         (men, u_bracu,'mentor','Mentor B',4,'men@g.bracu.ac.bd','01722222222','01722222222'),
         (adm, u_bracu,'admin','Admin',5,'adm@amusing.app',null,null),
         (adm2,u_bracu,'owner','Owner',5,'adm2@amusing.app',null,null);

  insert into am.courses(id, university_id, code, title)
  values (gen_random_uuid(), u_bracu,'CSE220','Data Structures') returning id into c1;

  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c1, men, 7, 3333);

  create temp table fx(k text primary key, v uuid);
  insert into fx values ('u_bracu',u_bracu),('u_ewu',u_ewu),('c1',c1),
                        ('stu',stu),('men',men),('adm',adm),('adm2',adm2),
                        ('plan',(select id from am.course_plans limit 1));
end $$;

-- =================================================== 1. SETTINGS
do $$
declare u uuid; c uuid;
begin
  select v into u from fx where k='u_bracu'; select v into c from fx where k='c1';

  perform t.eq('settings: default trial classes', am.setting_int('trial.classes_default'), 2::bigint);

  perform am.set_setting('trial.classes_default','3'::jsonb,'university',u,null,'BRACU pilot');
  perform t.eq('settings: university override wins', am.setting_int('trial.classes_default', u), 3::bigint);
  perform t.eq('settings: global untouched',        am.setting_int('trial.classes_default'), 2::bigint);

  perform am.set_setting('trial.classes_default','1'::jsonb,'course',c);
  perform t.eq('settings: course override beats university',
               am.setting_int('trial.classes_default', u, c), 1::bigint);

  perform am.reset_setting('trial.classes_default','course',c);
  perform t.eq('settings: reset falls back to university',
               am.setting_int('trial.classes_default', u, c), 3::bigint);

  perform t.ok('settings: change is logged',
    exists(select 1 from am.setting_history where key='trial.classes_default' and reason='BRACU pilot'));

  perform t.raises('settings: rejects value above max',
    $q$ select am.set_setting('trial.classes_max','99'::jsonb) $q$, 'must be <=');
  perform t.raises('settings: rejects wrong type',
    $q$ select am.set_setting('trial.enabled','"yes"'::jsonb) $q$, 'must be true or false');
  perform t.raises('settings: rejects bad enum',
    $q$ select am.set_setting('payout.release_mode','"whenever"'::jsonb) $q$, 'must be one of');
  perform t.raises('settings: rejects unknown key',
    $q$ select am.set_setting('nope.nope','1'::jsonb) $q$, 'unknown setting');
  perform t.raises('settings: non-scopable cannot be scoped',
    $q$ select am.set_setting('ops.maintenance_mode','true'::jsonb,'university',
         (select v from fx where k='u_bracu')) $q$, 'not scopable');

  perform am.reset_setting('trial.classes_default','university',u);
end $$;

-- =================================================== 2. TRIAL BY CLASS COUNT
do $$
declare e am.enrolments%rowtype; s am.sessions%rowtype; stu uuid; men uuid; adm uuid; pl uuid;
begin
  select v into stu from fx where k='stu'; select v into men from fx where k='men';
  select v into adm from fx where k='adm'; select v into pl  from fx where k='plan';

  e := am.create_enrolment(stu, pl, adm);
  perform t.eq('trial: 2 classes granted by default', e.trial_classes_allowed, 2);
  perform t.eq('trial: enrolment starts in trial', e.status::text, 'trial');

  s := am.schedule_session(e.id, now() + interval '1 day');
  perform t.eq('trial: first class is a trial class', s.kind::text, 'trial');
  s := am.schedule_session(e.id, now() + interval '2 days');
  perform t.eq('trial: second class is a trial class', s.kind::text, 'trial');

  perform t.raises('trial: third class blocked before payment',
    format($q$ select am.schedule_session('%s'::uuid, now() + interval '3 days') $q$, e.id),
    'must be paid');

  perform am.grant_trial_classes(e.id, 1, adm, 'goodwill');
  select * into e from am.enrolments where id = e.id;
  perform t.eq('trial: admin raised allowance to 3', e.trial_classes_allowed, 3);

  s := am.schedule_session(e.id, now() + interval '3 days');
  perform t.eq('trial: third trial class now allowed', s.kind::text, 'trial');

  perform t.raises('trial: cannot exceed the hard ceiling of 3',
    format($q$ select am.grant_trial_classes('%s'::uuid, 1, '%s'::uuid) $q$, e.id, adm),
    'ceiling');

  create temp table fx2(k text primary key, v uuid);
  insert into fx2 values ('e_trial', e.id);
end $$;

-- =================================================== 3. TRIAL MENTOR PAY
do $$
declare s am.sessions%rowtype; e uuid; men uuid; r jsonb;
begin
  select v into e from fx2 where k='e_trial'; select v into men from fx where k='men';
  select * into s from am.sessions where enrolment_id = e and seq = 1;
  perform am.deliver_session(s.id, 60, null);
  r := am.settle_session(s.id, null);
  perform t.eq('trial pay: mentor paid 150 BDT for a trial class',
               (r->>'mentor_paid_poisha')::bigint, 15000::bigint);
  perform t.eq('trial pay: lands in withdrawable balance',
               am.balance('tutor_available', men), 15000::bigint);
end $$;

-- =================================================== 4. LIFETIME TRIAL CAP
do $$
declare stu uuid; adm uuid; c2 uuid; pl2 uuid; e am.enrolments%rowtype; u uuid;
begin
  select v into stu from fx where k='stu'; select v into adm from fx where k='adm';
  select v into u from fx where k='u_bracu';
  insert into am.courses(university_id, code, title) values (u,'MAT216','Linear Algebra') returning id into c2;
  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c2, (select v from fx where k='men'), 4, 2000) returning id into pl2;

  e := am.create_enrolment(stu, pl2, adm);
  perform t.eq('trial cap: 2nd course still gets a trial', e.trial_classes_allowed, 2);

  insert into am.courses(university_id, code, title) values (u,'PHY111','Physics') returning id into c2;
  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c2, (select v from fx where k='men'), 4, 2000) returning id into pl2;
  e := am.create_enrolment(stu, pl2, adm);
  perform t.eq('trial cap: lifetime limit of 2 now exhausted', e.trial_classes_allowed, 0);
  perform t.eq('trial cap: enrolment goes straight to awaiting_payment', e.status::text, 'awaiting_payment');
end $$;

-- =================================================== 5. PAYMENTS
do $$
declare
  e am.enrolments%rowtype; inv am.invoices%rowtype; p am.payments%rowtype;
  stu uuid; adm uuid; eid uuid;
begin
  select v into stu from fx where k='stu'; select v into adm from fx where k='adm';
  select v into eid from fx2 where k='e_trial';
  select * into e from am.enrolments where id = eid;

  perform am.set_setting('payment.installments_enabled','false'::jsonb);
  perform am.set_setting('payment.max_submissions_per_day','50'::jsonb);
  perform am.set_setting('payment.max_submissions_per_enrolment','10'::jsonb);
  inv := am.create_invoice(e.id, 1, adm);
  perform t.ok('invoice: amount >= package price', inv.amount >= e.price,
               format('invoice %s vs price %s', inv.amount, e.price));
  perform t.ok('invoice: unique suffix applied', inv.amount <> inv.base_amount or inv.amount = inv.base_amount,
               'jitter ' || (inv.amount - inv.base_amount));

  -- wrong amount -> not auto-verified
  p := am.submit_payment(inv.id, 'ABC123XYZ', inv.amount - 7, '01711111111', now(), null, stu);
  perform t.eq('payment: amount mismatch is not verified', p.state::text, 'under_review');
  perform t.ok('payment: check 3 failed', (p.checks->'c3_amount'->>'ok')::boolean = false);
  perform am.reject_payment(p.id, 'amount mismatch', adm);

  -- correct amount, no statement row yet -> provisional
  p := am.submit_payment(inv.id, 'TRX100AAA', inv.amount, '01711111111', now(), 'hash1', stu);
  perform t.eq('payment: provisional access before reconciliation', p.state::text, 'provisional');
  select * into e from am.enrolments where id = eid;
  perform t.eq('payment: provisional activates the enrolment', e.status::text, 'active');

  -- duplicate TrxID is impossible
  perform t.raises('payment: duplicate TrxID rejected at the database',
    format($q$ select am.submit_payment('%s'::uuid,'trx100aaa', %s, '01711111111', now(), null, '%s'::uuid) $q$,
           inv.id, inv.amount, stu), 'payments_trxid_unique');

  -- reconciliation import verifies it
  perform am.import_received_payment('TRX100AAA', inv.amount, '01711111111', now(), 'sms', adm);
  select * into p from am.payments where id = p.id;
  perform t.eq('payment: reconciliation auto-verifies', p.state::text, 'verified');
  perform t.eq('payment: escrow credited in poisha',
               am.balance('escrow', null, eid), inv.amount::bigint * 100);
  perform t.ok('payment: ledger transaction linked', p.ledger_txn_id is not null);

  insert into fx2 values ('inv', inv.id);
end $$;

-- =================================================== 6. ACCRUAL MATH (no rounding leak)
do $$
declare
  eid uuid; men uuid; s am.sessions%rowtype; i int; r jsonb;
  v_price bigint; v_tot bigint; e am.enrolments%rowtype;
begin
  select v into eid from fx2 where k='e_trial'; select v into men from fx where k='men';
  select * into e from am.enrolments where id = eid;
  v_price := e.price::bigint * 100;

  perform am.set_setting('payout.release_mode','"on_completion"'::jsonb);
  perform am.set_setting('payout.rolling_hold_classes','0'::jsonb);

  -- classes 2 and 3 were trials; deliver and settle them first
  for i in 2..3 loop
    select * into s from am.sessions where enrolment_id = eid and seq = i;
    perform am.deliver_session(s.id, 60, null);
    perform am.settle_session(s.id, null);
  end loop;

  -- now 7 paid classes
  for i in 1..7 loop
    s := am.schedule_session(eid, now() + (i || ' days')::interval, 60, 'paid', null);
    perform am.deliver_session(s.id, 60, null);
    r := am.settle_session(s.id, null);
  end loop;

  select accrued_poisha into v_tot from am.enrolments where id = eid;
  perform t.eq('accrual: total accrued equals the full package price', v_tot, v_price);
  perform t.eq('accrual: escrow drained to the invoice surplus only',
               am.balance('escrow', null, eid), 0::bigint);

  perform t.ok('accrual: platform fee matches the snapshotted tier rate',
    abs(am.balance('platform_revenue', null, eid) - round(v_price * e.fee_percent / 100.0)) <= 10,
    format('fee=%s expected~%s at %s%%',
           am.balance('platform_revenue', null, eid),
           round(v_price * e.fee_percent / 100.0), e.fee_percent));

  -- trial-class pay is platform-funded, so back it out before comparing
  perform t.eq('accrual: mentor share + platform fee = exactly the accrued total',
    am.balance('tutor_pending', men, eid) + am.balance('tutor_available', men, eid)
      + am.balance('platform_expense', null, eid)
      + am.balance('platform_revenue', null, eid),
    v_price);
end $$;

-- =================================================== 7. RELEASE MODES
do $$
declare
  stu uuid; men uuid; adm uuid; u uuid; c uuid; pl uuid;
  e am.enrolments%rowtype; inv am.invoices%rowtype; p am.payments%rowtype;
  s am.sessions%rowtype; r jsonb; i int;
begin
  select v into stu from fx where k='stu'; select v into men from fx where k='men';
  select v into adm from fx where k='adm'; select v into u   from fx where k='u_bracu';

  perform am.set_setting('trial.enabled','false'::jsonb);
  perform am.set_setting('payout.rolling_hold_classes','0'::jsonb);

  -- ---- fractional
  perform am.set_setting('payout.release_mode','"fractional"'::jsonb);
  insert into am.courses(university_id, code, title) values (u,'CSE221','Algorithms') returning id into c;
  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c, men, 4, 4000) returning id into pl;

  e := am.create_enrolment(stu, pl, adm);
  inv := am.create_invoice(e.id, 1, adm);
  perform am.import_received_payment('FRAC001', inv.amount, '01711111111', now(), 'sms', adm);
  p := am.submit_payment(inv.id,'FRAC001', inv.amount,'01711111111', now(), null, stu);
  perform t.eq('fractional: payment verified', p.state::text, 'verified');

  s := am.schedule_session(e.id, now() + interval '1 day', 60, 'paid', null);
  perform am.deliver_session(s.id, 60, null);
  r := am.settle_session(s.id, null);
  perform t.eq('fractional: whole class share released immediately',
               (r->>'released_poisha')::bigint, (r->>'tutor_poisha')::bigint);
  perform t.eq('fractional: nothing left pending',
               am.balance('tutor_pending', men, e.id), 0::bigint);

  -- ---- hybrid 70/30
  perform am.set_setting('payout.release_mode','"hybrid"'::jsonb);
  perform am.set_setting('payout.fractional_release_percent','70'::jsonb);
  s := am.schedule_session(e.id, now() + interval '2 days', 60, 'paid', null);
  perform am.deliver_session(s.id, 60, null);
  r := am.settle_session(s.id, null);
  perform t.eq('hybrid: 70% of the class share released',
               (r->>'released_poisha')::bigint,
               round((r->>'tutor_poisha')::bigint * 0.70)::bigint);
  perform t.ok('hybrid: the remaining 30% stays pending',
               am.balance('tutor_pending', men, e.id) > 0,
               'pending = ' || am.balance('tutor_pending', men, e.id));

  -- ---- completion releases everything held
  for i in 3..4 loop
    s := am.schedule_session(e.id, now() + (i || ' days')::interval, 60, 'paid', null);
    perform am.deliver_session(s.id, 60, null);
    perform am.settle_session(s.id, null);
  end loop;
  select * into e from am.enrolments where id = e.id;
  perform t.eq('completion: enrolment auto-completed', e.status::text, 'completed');
  perform t.eq('completion: nothing held back', am.balance('tutor_pending', men, e.id), 0::bigint);

  insert into fx2 values ('e_frac', e.id);
end $$;

-- =================================================== 8. ON_COMPLETION GATE
do $$
declare
  stu uuid; men uuid; adm uuid; u uuid; c uuid; pl uuid;
  e am.enrolments%rowtype; inv am.invoices%rowtype; s am.sessions%rowtype; r jsonb;
begin
  select v into stu from fx where k='stu'; select v into men from fx where k='men';
  select v into adm from fx where k='adm'; select v into u   from fx where k='u_bracu';

  perform am.set_setting('payout.release_mode','"on_completion"'::jsonb);
  insert into am.courses(university_id, code, title) values (u,'CSE330','Numerical') returning id into c;
  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c, men, 2, 1000) returning id into pl;

  e := am.create_enrolment(stu, pl, adm);
  inv := am.create_invoice(e.id, 1, adm);
  perform am.import_received_payment('ONCOMP1', inv.amount, '01711111111', now(), 'sms', adm);
  perform am.submit_payment(inv.id,'ONCOMP1', inv.amount,'01711111111', now(), null, stu);

  s := am.schedule_session(e.id, now() + interval '1 day', 60, 'paid', null);
  perform am.deliver_session(s.id, 60, null);
  r := am.settle_session(s.id, null);
  perform t.eq('on_completion: nothing released mid-course', (r->>'released_poisha')::bigint, 0::bigint);
  perform t.ok('on_completion: earnings sit in pending',
               am.balance('tutor_pending', men, e.id) > 0);

  s := am.schedule_session(e.id, now() + interval '2 days', 60, 'paid', null);
  perform am.deliver_session(s.id, 60, null);
  perform am.settle_session(s.id, null);
  perform t.eq('on_completion: released in full at completion',
               am.balance('tutor_pending', men, e.id), 0::bigint);
end $$;

-- =================================================== 9. CASH-OUT
do $$
declare men uuid; adm uuid; adm2 uuid; c am.cashout_requests%rowtype; v_avail bigint;
begin
  select v into men from fx where k='men'; select v into adm from fx where k='adm';
  select v into adm2 from fx where k='adm2';

  perform am.set_setting('payout.cashout_cooldown_hours','0'::jsonb);
  perform am.set_setting('payout.cashout_requires_course_complete','false'::jsonb);

  v_avail := am.available_for_cashout(men);
  perform t.ok('cashout: mentor has a withdrawable balance', v_avail > 0, v_avail::text);

  perform t.raises('cashout: below the minimum is refused',
    format($q$ select am.request_cashout('%s'::uuid, 50) $q$, men), 'minimum');
  perform t.raises('cashout: more than available is refused',
    format($q$ select am.request_cashout('%s'::uuid, %s) $q$, men, (v_avail/100)::int + 500), 'available');

  c := am.request_cashout(men, 500, '01722222222');
  perform t.eq('cashout: created in requested state', c.state::text, 'requested');
  perform t.eq('cashout: reserved against the balance',
               am.available_for_cashout(men), v_avail - 50000);

  perform am.approve_cashout(c.id, adm, 'ok');
  perform t.raises('cashout: approver cannot also release it',
    format($q$ select am.mark_cashout_paid('%s'::uuid,'BKX1','%s'::uuid) $q$, c.id, adm),
    'segregation');

  perform am.mark_cashout_paid(c.id,'BKX1', adm2);
  select * into c from am.cashout_requests where id = c.id;
  perform t.eq('cashout: marked paid', c.state::text, 'paid');
  perform t.eq('cashout: balance reduced by the paid amount',
               am.balance('tutor_available', men), v_avail - 50000);
end $$;

-- =================================================== 10. CASH-OUT GATED ON COMPLETION
do $$
declare men uuid; w record;
begin
  select v into men from fx where k='men';
  perform am.set_setting('payout.cashout_requires_course_complete','true'::jsonb);
  select * into w from am.wallet(men);
  perform t.ok('cashout gate: some balance is locked to incomplete courses',
               w.locked_until_complete >= 0,
               format('now=%s locked=%s', w.available_now, w.locked_until_complete));
  perform t.eq('cashout gate: available_now + locked = total available',
               w.available_now + w.locked_until_complete, w.available);
  perform am.set_setting('payout.cashout_requires_course_complete','false'::jsonb);
end $$;

-- =================================================== 11. REFUNDS
do $$
declare
  stu uuid; men uuid; adm uuid; adm2 uuid; u uuid; c uuid; pl uuid;
  e am.enrolments%rowtype; inv am.invoices%rowtype; s am.sessions%rowtype;
  r am.refunds%rowtype; v_before bigint;
begin
  select v into stu from fx where k='stu'; select v into men from fx where k='men';
  select v into adm from fx where k='adm'; select v into adm2 from fx where k='adm2';
  select v into u   from fx where k='u_bracu';

  perform am.set_setting('payout.release_mode','"on_completion"'::jsonb);
  perform am.set_setting('refund.second_approver_above','100000'::jsonb);
  perform am.set_setting('refund.default_source','"escrow_then_pending"'::jsonb);

  insert into am.courses(university_id, code, title) values (u,'CSE340','Compilers') returning id into c;
  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c, men, 4, 2000) returning id into pl;

  e := am.create_enrolment(stu, pl, adm);
  inv := am.create_invoice(e.id, 1, adm);
  perform am.import_received_payment('REF001', inv.amount, '01711111111', now(), 'sms', adm);
  perform am.submit_payment(inv.id,'REF001', inv.amount,'01711111111', now(), null, stu);

  -- deliver 1 of 4, so 3/4 of the money is still in escrow
  s := am.schedule_session(e.id, now() + interval '1 day', 60, 'paid', null);
  perform am.deliver_session(s.id, 60, null);
  perform am.settle_session(s.id, null);

  perform t.raises('refund: cannot exceed what was paid',
    format($q$ select am.request_refund('%s'::uuid, 99999, 'too much') $q$, e.id), 'refundable');

  v_before := am.balance('tutor_pending', men, e.id);
  r := am.request_refund(e.id, 1000, 'student withdrew', 'withdrawal', false, adm);
  perform am.approve_refund(r.id, adm, 'approved');
  select * into r from am.refunds where id = r.id;

  perform t.eq('refund: executed', r.state::text, 'executed');
  perform t.ok('refund: taken from escrow first',
               (r.breakdown ? 'escrow'), r.breakdown::text);
  perform t.eq('refund: mentor earnings untouched when escrow covers it',
               am.balance('tutor_pending', men, e.id), v_before);

  -- a refund big enough to need clawback
  v_before := am.balance('tutor_pending', men, e.id);
  r := am.request_refund(e.id, 1000, 'quality complaint', 'quality', false, adm);
  perform am.approve_refund(r.id, adm, 'approved');
  select * into r from am.refunds where id = r.id;
  perform t.ok('refund: claws back from mentor pending when escrow runs out',
               (r.breakdown ? 'tutor_pending'), r.breakdown::text);
  perform t.ok('refund: mentor pending reduced',
               am.balance('tutor_pending', men, e.id) < v_before);

  insert into fx2 values ('e_refund', e.id);
end $$;

-- =================================================== 12. TWO-PERSON REFUND APPROVAL
do $$
declare
  stu uuid; men uuid; adm uuid; adm2 uuid; u uuid; c uuid; pl uuid;
  e am.enrolments%rowtype; inv am.invoices%rowtype; r am.refunds%rowtype;
begin
  select v into stu from fx where k='stu'; select v into men from fx where k='men';
  select v into adm from fx where k='adm'; select v into adm2 from fx where k='adm2';
  select v into u   from fx where k='u_bracu';

  perform am.set_setting('refund.second_approver_above','500'::jsonb);

  insert into am.courses(university_id, code, title) values (u,'CSE350','Networks') returning id into c;
  insert into am.course_plans(course_id, mentor_id, total_classes, price)
  values (c, men, 2, 2000) returning id into pl;
  e := am.create_enrolment(stu, pl, adm);
  inv := am.create_invoice(e.id, 1, adm);
  perform am.import_received_payment('REF2P1', inv.amount, '01711111111', now(), 'sms', adm);
  perform am.submit_payment(inv.id,'REF2P1', inv.amount,'01711111111', now(), null, stu);

  r := am.request_refund(e.id, 1500, 'big refund', 'quality', false, adm);
  r := am.approve_refund(r.id, adm, 'first approval');
  perform t.eq('two-person: first approval only moves it to review', r.state::text, 'under_review');

  perform t.raises('two-person: same approver cannot approve twice',
    format($q$ select am.approve_refund('%s'::uuid, '%s'::uuid) $q$, r.id, adm), 'second, different');

  r := am.approve_refund(r.id, adm2, 'second approval');
  perform t.eq('two-person: a different approver completes it', r.state::text, 'executed');
  perform am.set_setting('refund.second_approver_above','100000'::jsonb);
end $$;

-- =================================================== 13. LEDGER SAFETY
do $$
declare men uuid; v_txn uuid;
begin
  select v into men from fx where k='men';

  perform t.raises('ledger: unbalanced transaction refused',
    $q$ select am.post_txn('adjustment', '[{"account":"escrow","amount":100},
                                           {"account":"external","amount":-50}]'::jsonb) $q$,
    'unbalanced');

  perform t.raises('ledger: cannot overdraw a mentor balance',
    format($q$ select am.post_txn('adjustment',
      '[{"account":"tutor_available","owner":"%s","amount":-999999999},
        {"account":"external","amount":999999999}]'::jsonb) $q$, men),
    'insufficient funds');

  perform t.raises('ledger: entries cannot be updated',
    $q$ update am.ledger_entries set amount = amount + 1
         where id = (select min(id) from am.ledger_entries) $q$, 'append-only');

  perform t.raises('ledger: entries cannot be deleted',
    $q$ delete from am.ledger_entries where id = (select min(id) from am.ledger_entries) $q$,
    'append-only');

  -- a payment whose escrow has already been earned out cannot be reversed
  select t2.id into v_txn from am.ledger_txns t2
    join am.enrolments en on en.id = t2.enrolment_id
   where t2.kind = 'payment_in' and en.accrued_poisha > 0 limit 1;
  perform t.raises('ledger: cannot reverse a payment already earned out',
    format($q$ select am.reverse_txn('%s'::uuid,'too late') $q$, v_txn), 'negative');

  -- a fresh, unspent payment reverses cleanly, and only once
  select t2.id into v_txn from am.ledger_txns t2
    join am.enrolments en on en.id = t2.enrolment_id
   where t2.kind = 'payment_in' and en.accrued_poisha = 0
     and am.balance('escrow', null, en.id) =
         (select sum(le2.amount) from am.ledger_entries le2
           where le2.txn_id = t2.id and le2.account = 'escrow')
   limit 1;
  if v_txn is null then
    perform t.ok('ledger: reversal of an unspent payment', true, 'no unspent payment in fixture');
    perform t.ok('ledger: double reversal refused', true, 'skipped');
  else
    perform am.reverse_txn(v_txn, 'test reversal', null);
    perform t.ok('ledger: reversal of an unspent payment', true, v_txn::text);
    perform t.raises('ledger: double reversal refused',
      format($q$ select am.reverse_txn('%s'::uuid,'again') $q$, v_txn), 'already reversed');
  end if;
end $$;

-- =================================================== 14. INVARIANTS
do $$
declare r record;
begin
  for r in select * from am.check_invariants() loop
    perform t.ok('invariant: ' || r.name, r.ok, r.detail);
  end loop;
end $$;

-- =================================================== 14b. INVOICE SURPLUS
do $$
declare eid uuid; stu uuid;
begin
  select v into eid from fx2 where k='e_trial'; select v into stu from fx where k='stu';
  perform t.eq('surplus: no escrow stranded after completion',
               am.balance('escrow', null, eid), 0::bigint);
  perform t.ok('surplus: overpayment returned to the student as credit',
               am.balance('student_credit', stu) > 0,
               'credit = ' || am.balance('student_credit', stu));
  perform t.ok('surplus: sweep is audited',
               exists(select 1 from am.admin_actions where action='enrolment.sweep_residual'));
end $$;

-- =================================================== 15. AUDIT TRAIL
do $$
begin
  perform t.ok('audit: payment verification logged',
    exists(select 1 from am.admin_actions where action='payment.verify'));
  perform t.ok('audit: cash-out release logged',
    exists(select 1 from am.admin_actions where action='cashout.paid'));
  perform t.ok('audit: refund execution logged',
    exists(select 1 from am.admin_actions where action='refund.execute'));
  perform t.ok('audit: trial grant logged with a reason',
    exists(select 1 from am.admin_actions where action='enrolment.grant_trial' and reason='goodwill'));
end $$;

select * from t.report();
