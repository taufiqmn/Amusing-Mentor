-- =====================================================================
-- 005 · INVOICES, bKash PAYMENTS, RECONCILIATION
-- =====================================================================

do $$ begin create type am.payment_state as enum
  ('submitted','under_review','flagged','verified','provisional','rejected','reversed');
exception when duplicate_object then null; end $$;

create table if not exists am.invoices (
  id           uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references am.enrolments(id) on delete cascade,
  amount       int  not null check (amount > 0),   -- BDT incl. unique suffix
  base_amount  int  not null,
  installment_no int not null default 1,
  expires_at   timestamptz not null,
  state        text not null default 'open' check (state in ('open','paid','expired','void')),
  created_at   timestamptz not null default now()
);
create index if not exists invoices_enrolment_idx on am.invoices(enrolment_id, state);

-- What your bKash account actually received. Populated by manual import,
-- SMS forwarding, or a merchant API. This is the source of truth for check 6.
create table if not exists am.received_payments (
  id           uuid primary key default gen_random_uuid(),
  trxid_norm   text not null unique,
  amount       int  not null,
  sender_msisdn text,
  received_at  timestamptz not null,
  source       text not null default 'manual_import'
               check (source in ('manual_import','sms','api')),
  matched_payment_id uuid,
  imported_by  uuid,
  created_at   timestamptz not null default now()
);

create table if not exists am.payments (
  id              uuid primary key default gen_random_uuid(),
  invoice_id      uuid not null references am.invoices(id) on delete cascade,
  enrolment_id    uuid not null references am.enrolments(id) on delete cascade,
  payer_id        uuid not null references am.profiles(id),
  method          text not null default 'bkash',
  trxid_raw       text not null,
  trxid_norm      text not null,
  amount          int  not null check (amount > 0),
  sender_msisdn   text,
  claimed_at      timestamptz not null default now(),
  screenshot_hash text,
  state           am.payment_state not null default 'submitted',
  checks          jsonb not null default '{}',
  risk_score      numeric(4,3) not null default 0,
  ledger_txn_id   uuid references am.ledger_txns(id),
  reviewed_by     uuid,
  reviewed_at     timestamptz,
  review_note     text,
  provisional_until timestamptz,
  created_at      timestamptz not null default now(),
  constraint payments_trxid_unique unique (trxid_norm)
);
create unique index if not exists payments_screenshot_uniq
  on am.payments(screenshot_hash) where screenshot_hash is not null;
create index if not exists payments_state_idx on am.payments(state, created_at desc);

-- -------------------------------------------------------- normaliser
create or replace function am.norm_trxid(p text) returns text language sql immutable as $$
  select translate(upper(regexp_replace(coalesce(p,''), '[^A-Za-z0-9]', '', 'g')),
                   'OIL', '011')
$$;

-- ------------------------------------------------------- fee tier
create or replace function am.fee_percent_for(p_mentor uuid, p_university uuid default null)
returns numeric language plpgsql stable as $$
declare n int; t jsonb;
begin
  select completed_sessions into n from am.profiles where id = p_mentor;
  n := coalesce(n, 0);
  t := am.setting('pricing.fee_tier_thresholds', p_university);
  if n >= (t->>'partner')::int     then return am.setting_num('pricing.fee_tier_partner_percent', p_university); end if;
  if n >= (t->>'trusted')::int     then return am.setting_num('pricing.fee_tier_trusted_percent', p_university); end if;
  if n >= (t->>'established')::int then return am.setting_num('pricing.fee_tier_established_percent', p_university); end if;
  return am.setting_num('pricing.fee_tier_new_percent', p_university);
end $$;

-- ------------------------------------------------------- invoicing
create or replace function am.create_invoice(
  p_enrolment uuid, p_installment int default 1, p_actor uuid default null
) returns am.invoices language plpgsql security definer set search_path = am, public as $$
declare
  e am.enrolments%rowtype; inv am.invoices%rowtype;
  v_n int; v_base int; v_jitter int; v_amount int; v_minutes int;
begin
  select * into e from am.enrolments where id = p_enrolment for update;
  if not found then raise exception 'no such enrolment' using errcode='22023'; end if;
  if e.status in ('completed','cancelled','refunded') then
    raise exception 'enrolment is %', e.status using errcode='22023';
  end if;

  v_n := case when am.setting_bool('payment.installments_enabled', e.university_id)
              then am.setting_int('payment.installment_count', e.university_id) else 1 end;
  if p_installment > v_n then
    raise exception 'only % instalment(s) configured', v_n using errcode='22023';
  end if;

  -- split the package price across instalments, remainder on the first
  v_base := (e.price / v_n) + case when p_installment = 1 then e.price % v_n else 0 end;

  v_jitter := am.setting_int('pricing.invoice_amount_jitter', e.university_id);
  v_amount := v_base + case when v_jitter > 0
                            then (abs(hashtext(p_enrolment::text || p_installment::text)) % (v_jitter + 1))
                            else 0 end;
  v_minutes := am.setting_int('pricing.invoice_validity_minutes', e.university_id);

  update am.invoices set state = 'void'
   where enrolment_id = p_enrolment and installment_no = p_installment and state = 'open';

  insert into am.invoices(enrolment_id, amount, base_amount, installment_no, expires_at)
  values (p_enrolment, v_amount, v_base, p_installment, now() + make_interval(mins => v_minutes::int))
  returning * into inv;

  perform am.log_admin('invoice.create','invoice', inv.id, null,
                       to_jsonb(inv), v_amount, null, p_actor);
  return inv;
end $$;

-- =================================================== the eight checks
create or replace function am.run_payment_checks(p_payment uuid)
returns jsonb language plpgsql stable as $$
declare
  p am.payments%rowtype; inv am.invoices%rowtype; e am.enrolments%rowtype;
  prof am.profiles%rowtype; rp am.received_payments%rowtype;
  r jsonb := '{}'; v_regex text; v_hours int; v_dups int; v_today int;
begin
  select * into p from am.payments where id = p_payment;
  select * into inv from am.invoices where id = p.invoice_id;
  select * into e from am.enrolments where id = p.enrolment_id;
  select * into prof from am.profiles where id = p.payer_id;

  v_regex := am.setting_text('payment.trxid_regex', e.university_id);
  r := r || jsonb_build_object('c1_format',
        jsonb_build_object('ok', p.trxid_norm ~ v_regex, 'value', p.trxid_norm));

  select count(*) into v_dups from am.payments
   where trxid_norm = p.trxid_norm and id <> p.id;
  r := r || jsonb_build_object('c2_unique',
        jsonb_build_object('ok', v_dups = 0, 'duplicates', v_dups));

  r := r || jsonb_build_object('c3_amount',
        jsonb_build_object('ok', p.amount = inv.amount,
                           'expected', inv.amount, 'got', p.amount));

  r := r || jsonb_build_object('c4_sender',
        jsonb_build_object(
          'ok', (not am.setting_bool('payment.require_sender_number', e.university_id))
                or (p.sender_msisdn is not null
                    and (not am.setting_bool('payment.sender_must_match_account', e.university_id)
                         or p.sender_msisdn = prof.phone)),
          'sender', p.sender_msisdn));

  v_hours := am.setting_int('payment.claim_window_hours', e.university_id);
  r := r || jsonb_build_object('c5_timing',
        jsonb_build_object('ok', p.claimed_at >= now() - make_interval(hours => v_hours)
                                 and p.claimed_at <= now() + interval '10 minutes',
                           'window_hours', v_hours));

  select * into rp from am.received_payments where trxid_norm = p.trxid_norm;
  r := r || jsonb_build_object('c6_statement',
        jsonb_build_object('ok', found and rp.amount = p.amount,
                           'matched', found,
                           'statement_amount', case when found then rp.amount end));

  r := r || jsonb_build_object('c7_screenshot',
        jsonb_build_object('ok', p.screenshot_hash is null
              or not exists (select 1 from am.payments q
                              where q.screenshot_hash = p.screenshot_hash and q.id <> p.id)));

  select count(*) into v_today from am.payments
   where payer_id = p.payer_id and created_at > now() - interval '24 hours';
  r := r || jsonb_build_object('c8_account_risk',
        jsonb_build_object(
          'ok', prof.status = 'active'
                and v_today <= am.setting_int('payment.max_submissions_per_day', e.university_id)
                and not exists (select 1 from am.payments q
                                 where q.payer_id = p.payer_id and q.state = 'rejected'
                                   and q.created_at > now() - interval '30 days'
                                 having count(*) >= 3),
          'submissions_today', v_today, 'account_status', prof.status));

  return r;
end $$;

create or replace function am.checks_all_pass(p_checks jsonb) returns boolean
language sql immutable as $$
  select bool_and((v->>'ok')::boolean) from jsonb_each(p_checks) as t(k, v)
$$;

-- =================================================== submit a payment
create or replace function am.submit_payment(
  p_invoice uuid, p_trxid text, p_amount int,
  p_sender text default null, p_claimed_at timestamptz default now(),
  p_screenshot_hash text default null, p_payer uuid default null
) returns am.payments language plpgsql security definer set search_path = am, public as $$
declare
  inv am.invoices%rowtype; e am.enrolments%rowtype; p am.payments%rowtype;
  v_payer uuid; v_checks jsonb; v_tries int; v_auto boolean;
begin
  v_payer := coalesce(p_payer, auth.uid());
  select * into inv from am.invoices where id = p_invoice for update;
  if not found then raise exception 'no such invoice' using errcode='22023'; end if;
  if inv.state <> 'open' then raise exception 'invoice is %', inv.state using errcode='22023'; end if;
  if inv.expires_at < now() then
    update am.invoices set state='expired' where id = inv.id;
    raise exception 'invoice expired; request a new one' using errcode='22023';
  end if;

  select * into e from am.enrolments where id = inv.enrolment_id;

  select count(*) into v_tries from am.payments where enrolment_id = e.id;
  if v_tries >= am.setting_int('payment.max_submissions_per_enrolment', e.university_id) then
    raise exception 'too many payment attempts on this enrolment' using errcode='22023';
  end if;

  if p_amount > am.setting_int('payment.per_transaction_cap', e.university_id) then
    raise exception 'amount exceeds the per-transaction cap' using errcode='22023';
  end if;

  insert into am.payments(invoice_id, enrolment_id, payer_id, trxid_raw, trxid_norm,
                          amount, sender_msisdn, claimed_at, screenshot_hash)
  values (p_invoice, e.id, v_payer, p_trxid, am.norm_trxid(p_trxid),
          p_amount, p_sender, p_claimed_at, p_screenshot_hash)
  returning * into p;

  v_checks := am.run_payment_checks(p.id);
  v_auto := am.setting_bool('payment.auto_verify_enabled', e.university_id);

  if am.checks_all_pass(v_checks) and v_auto then
    update am.payments set checks = v_checks where id = p.id;
    return am.verify_payment(p.id, null, 'auto: all checks passed');
  elsif (v_checks->'c6_statement'->>'ok')::boolean = false
        and am.checks_all_pass(v_checks - 'c6_statement')
        and am.setting_bool('payment.provisional_access_enabled', e.university_id) then
    update am.payments
       set checks = v_checks, state = 'provisional',
           provisional_until = now() + make_interval(
             hours => am.setting_int('payment.provisional_access_hours', e.university_id)::int)
     where id = p.id returning * into p;
    update am.enrolments set status = 'active' where id = e.id and status <> 'completed';
  else
    update am.payments
       set checks = v_checks,
           state = (case when (v_checks->'c2_unique'->>'ok')::boolean = false
                         then 'flagged' else 'under_review' end)::am.payment_state
     where id = p.id returning * into p;
  end if;

  return p;
end $$;

-- =================================================== verify a payment
create or replace function am.verify_payment(
  p_payment uuid, p_actor uuid default null, p_note text default null
) returns am.payments language plpgsql security definer set search_path = am, public as $$
declare
  p am.payments%rowtype; e am.enrolments%rowtype; v_txn uuid; v_poisha bigint;
begin
  select * into p from am.payments where id = p_payment for update;
  if not found then raise exception 'no such payment' using errcode='22023'; end if;
  if p.state = 'verified' then return p; end if;
  if p.state = 'reversed' then raise exception 'payment was reversed' using errcode='22023'; end if;

  select * into e from am.enrolments where id = p.enrolment_id for update;
  v_poisha := p.amount::bigint * 100;

  v_txn := am.post_txn('payment_in',
    jsonb_build_array(
      jsonb_build_object('account','external','amount', -v_poisha),
      jsonb_build_object('account','escrow','amount', v_poisha, 'enrolment', e.id)),
    e.id, null, 'bKash ' || p.trxid_norm, p_actor);

  update am.payments
     set state = 'verified', ledger_txn_id = v_txn,
         reviewed_by = coalesce(p_actor, auth.uid()), reviewed_at = now(),
         review_note = p_note, provisional_until = null
   where id = p.id returning * into p;

  update am.invoices set state = 'paid' where id = p.invoice_id;
  update am.received_payments set matched_payment_id = p.id where trxid_norm = p.trxid_norm;
  update am.enrolments set status = 'active'
   where id = e.id and status in ('trial','awaiting_payment');

  perform am.log_admin('payment.verify','payment', p.id, null,
                       jsonb_build_object('txn', v_txn), v_poisha, p_note, p_actor);
  return p;
end $$;

create or replace function am.reject_payment(
  p_payment uuid, p_reason text, p_actor uuid default null
) returns am.payments language plpgsql security definer set search_path = am, public as $$
declare p am.payments%rowtype;
begin
  select * into p from am.payments where id = p_payment for update;
  if p.state = 'verified' then
    raise exception 'verified payments must be reversed, not rejected' using errcode='22023';
  end if;
  update am.payments set state='rejected', reviewed_by = coalesce(p_actor, auth.uid()),
         reviewed_at = now(), review_note = p_reason
   where id = p_payment returning * into p;
  update am.enrolments set status = 'awaiting_payment'
   where id = p.enrolment_id and status = 'active'
     and not exists (select 1 from am.payments q
                      where q.enrolment_id = p.enrolment_id and q.state in ('verified','provisional'));
  perform am.log_admin('payment.reject','payment', p_payment, null, null, null, p_reason, p_actor);
  return p;
end $$;

-- ============================================ reconciliation importer
create or replace function am.import_received_payment(
  p_trxid text, p_amount int, p_sender text,
  p_received_at timestamptz, p_source text default 'manual_import',
  p_actor uuid default null
) returns jsonb language plpgsql security definer set search_path = am, public as $$
declare v_norm text; v_p am.payments%rowtype; v_checks jsonb; v_res jsonb;
begin
  v_norm := am.norm_trxid(p_trxid);
  insert into am.received_payments(trxid_norm, amount, sender_msisdn, received_at, source, imported_by)
  values (v_norm, p_amount, p_sender, p_received_at, p_source, coalesce(p_actor, auth.uid()))
  on conflict (trxid_norm) do nothing;

  select * into v_p from am.payments
   where trxid_norm = v_norm and state in ('submitted','under_review','flagged','provisional')
   limit 1;

  if not found then
    return jsonb_build_object('imported', true, 'matched', false);
  end if;

  v_checks := am.run_payment_checks(v_p.id);
  update am.payments set checks = v_checks where id = v_p.id;

  if am.checks_all_pass(v_checks)
     and am.setting_bool('payment.auto_verify_enabled') then
    perform am.verify_payment(v_p.id, p_actor, 'auto: matched on reconciliation import');
    v_res := jsonb_build_object('imported', true, 'matched', true,
                                'payment', v_p.id, 'verified', true);
  else
    v_res := jsonb_build_object('imported', true, 'matched', true,
                                'payment', v_p.id, 'verified', false, 'checks', v_checks);
  end if;
  return v_res;
end $$;

-- =============================== revoke provisional access that never matched
create or replace function am.expire_provisional_payments()
returns int language plpgsql security definer set search_path = am, public as $$
declare n int := 0; r record;
begin
  for r in select * from am.payments
            where state = 'provisional' and provisional_until < now() loop
    update am.payments set state = 'under_review',
           review_note = 'provisional window expired without reconciliation'
     where id = r.id;
    update am.enrolments set status = 'awaiting_payment'
     where id = r.enrolment_id and status = 'active';
    perform am.log_admin('payment.provisional_expired','payment', r.id);
    n := n + 1;
  end loop;
  return n;
end $$;
