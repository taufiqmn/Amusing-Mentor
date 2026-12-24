-- =====================================================================
-- 004 · WALLET & DOUBLE-ENTRY LEDGER
-- All money is integer poisha (1 BDT = 100 poisha). No floats anywhere.
-- Every movement is a balanced transaction: entries must sum to zero.
-- Balances are always derived, never stored, so they cannot drift.
-- =====================================================================

do $$ begin create type am.ledger_account as enum (
  'external',          -- the outside world: bKash in and out
  'escrow',            -- student money the platform holds
  'tutor_pending',     -- mentor has earned it, cannot withdraw yet
  'tutor_available',   -- mentor may cash out
  'platform_revenue',  -- commission
  'platform_expense',  -- trial class pay, goodwill, promo
  'student_credit',    -- refund kept as in-platform credit
  'writeoff'           -- admin correction counterparty
); exception when duplicate_object then null; end $$;

do $$ begin create type am.txn_kind as enum (
  'payment_in','earning_accrual','earning_release','completion_release',
  'cashout_reserve','cashout_paid','cashout_reversed',
  'refund_out','refund_as_credit','credit_spend',
  'trial_mentor_pay','adjustment','reversal'
); exception when duplicate_object then null; end $$;

create table if not exists am.ledger_txns (
  id           uuid primary key default gen_random_uuid(),
  kind         am.txn_kind not null,
  enrolment_id uuid references am.enrolments(id),
  session_id   uuid references am.sessions(id),
  memo         text,
  reverses     uuid references am.ledger_txns(id),
  created_by   uuid,
  created_at   timestamptz not null default now()
);
create index if not exists ledger_txns_enrolment_idx on am.ledger_txns(enrolment_id, created_at);

create table if not exists am.ledger_entries (
  id            bigserial primary key,
  txn_id        uuid not null references am.ledger_txns(id) on delete cascade,
  account       am.ledger_account not null,
  owner_id      uuid references am.profiles(id),
  enrolment_id  uuid references am.enrolments(id),
  amount        bigint not null,              -- signed poisha; + into the bucket, - out
  created_at    timestamptz not null default now(),
  constraint entry_nonzero check (amount <> 0)
);
create index if not exists ledger_entries_owner_idx on am.ledger_entries(account, owner_id);
create index if not exists ledger_entries_enrol_idx on am.ledger_entries(enrolment_id, account);
create index if not exists ledger_entries_txn_idx   on am.ledger_entries(txn_id);

-- The ledger is append-only. No updates, no deletes, ever. Corrections
-- are made by posting a reversing transaction.
create or replace function am.fn_ledger_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'ledger_entries is append-only; post a reversing transaction instead'
    using errcode = '42501';
end $$;

drop trigger if exists trg_ledger_no_update on am.ledger_entries;
create trigger trg_ledger_no_update
  before update or delete on am.ledger_entries
  for each row execute function am.fn_ledger_immutable();

-- ======================================================== balances
create or replace function am.balance(
  p_account am.ledger_account,
  p_owner   uuid default null,
  p_enrolment uuid default null
) returns bigint language sql stable as $$
  select coalesce(sum(amount), 0)::bigint
    from am.ledger_entries
   where account = p_account
     and (p_owner is null or owner_id = p_owner)
     and (p_enrolment is null or enrolment_id = p_enrolment)
$$;

-- ======================================================== posting
-- p_entries: [{"account":"escrow","owner":null,"enrolment":"<uuid>","amount":340000}, ...]
create or replace function am.post_txn(
  p_kind       am.txn_kind,
  p_entries    jsonb,
  p_enrolment  uuid default null,
  p_session    uuid default null,
  p_memo       text default null,
  p_actor      uuid default null,
  p_reverses   uuid default null
) returns uuid language plpgsql security definer set search_path = am, public as $$
declare
  v_txn uuid;
  v_sum bigint := 0;
  e      jsonb;
  v_acct am.ledger_account;
  v_own  uuid;
  v_enr  uuid;
  v_amt  bigint;
  r      record;
begin
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) < 2 then
    raise exception 'a transaction needs at least two entries' using errcode = '22023';
  end if;

  for e in select * from jsonb_array_elements(p_entries) loop
    v_sum := v_sum + (e->>'amount')::bigint;
  end loop;
  if v_sum <> 0 then
    raise exception 'unbalanced transaction: entries sum to % poisha, must be 0', v_sum
      using errcode = '23514';
  end if;

  insert into am.ledger_txns(kind, enrolment_id, session_id, memo, created_by, reverses)
  values (p_kind, p_enrolment, p_session, p_memo, coalesce(p_actor, auth.uid()), p_reverses)
  returning id into v_txn;

  for e in select * from jsonb_array_elements(p_entries) loop
    v_acct := (e->>'account')::am.ledger_account;
    v_own  := nullif(e->>'owner','')::uuid;
    v_enr  := coalesce(nullif(e->>'enrolment','')::uuid, p_enrolment);
    v_amt  := (e->>'amount')::bigint;
    insert into am.ledger_entries(txn_id, account, owner_id, enrolment_id, amount)
    values (v_txn, v_acct, v_own, v_enr, v_amt);
  end loop;

  -- Invariants that must hold after every posting.
  for r in
    select distinct (x->>'account')::am.ledger_account as acct,
                    nullif(x->>'owner','')::uuid       as own,
                    coalesce(nullif(x->>'enrolment','')::uuid, p_enrolment) as enr
      from jsonb_array_elements(p_entries) x
  loop
    if r.acct in ('tutor_available','tutor_pending','student_credit')
       and am.balance(r.acct, r.own) < 0 then
      raise exception 'insufficient funds: % balance for % would go negative', r.acct, r.own
        using errcode = '23514';
    end if;
    if r.acct = 'escrow' and r.enr is not null
       and am.balance('escrow', null, r.enr) < 0 then
      raise exception 'escrow for enrolment % would go negative', r.enr
        using errcode = '23514';
    end if;
  end loop;

  return v_txn;
end $$;

-- ======================================================== reversal
create or replace function am.reverse_txn(p_txn uuid, p_reason text, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = am, public as $$
declare v_entries jsonb; v_kind am.txn_kind; v_enr uuid; v_new uuid;
begin
  select kind, enrolment_id into v_kind, v_enr from am.ledger_txns where id = p_txn;
  if not found then raise exception 'no such transaction %', p_txn; end if;
  if exists (select 1 from am.ledger_txns where reverses = p_txn) then
    raise exception 'transaction % already reversed', p_txn using errcode = '23505';
  end if;

  select jsonb_agg(jsonb_build_object(
           'account', account::text, 'owner', owner_id,
           'enrolment', enrolment_id, 'amount', -amount))
    into v_entries
    from am.ledger_entries where txn_id = p_txn;

  v_new := am.post_txn('reversal', v_entries, v_enr, null,
                       coalesce(p_reason,'reversal'), p_actor, p_txn);
  perform am.log_admin('ledger.reverse','ledger_txn', p_txn, null,
                       jsonb_build_object('reversal_txn', v_new), null, p_reason, p_actor);
  return v_new;
end $$;

-- ======================================================== wallet view
create or replace function am.wallet(p_mentor uuid)
returns table (
  pending            bigint,
  available          bigint,
  available_now      bigint,
  locked_until_complete bigint,
  lifetime_earned    bigint,
  lifetime_paid      bigint,
  currency           text
) language plpgsql stable as $$
declare v_gate boolean;
begin
  v_gate := am.setting_bool('payout.cashout_requires_course_complete');

  return query
  with avail as (
    select le.enrolment_id, sum(le.amount) amt
      from am.ledger_entries le
     where le.account = 'tutor_available' and le.owner_id = p_mentor
     group by le.enrolment_id
  ),
  gated as (
    -- entries with no enrolment (cash-outs, adjustments) are never "locked to a course"
    select coalesce(sum(a.amt) filter (
             where not v_gate or a.enrolment_id is null or e.status = 'completed'), 0)::bigint as now_amt,
           coalesce(sum(a.amt) filter (
             where v_gate and a.enrolment_id is not null
               and coalesce(e.status::text,'') <> 'completed'), 0)::bigint as later_amt
      from avail a left join am.enrolments e on e.id = a.enrolment_id
  )
  select
    am.balance('tutor_pending',   p_mentor),
    am.balance('tutor_available', p_mentor),
    g.now_amt,
    g.later_amt,
    coalesce((select sum(amount) from am.ledger_entries
               where owner_id = p_mentor and account in ('tutor_pending','tutor_available')
                 and amount > 0), 0)::bigint,
    coalesce((select -sum(le.amount) from am.ledger_entries le
               join am.ledger_txns t on t.id = le.txn_id
              where le.owner_id = p_mentor and le.account = 'tutor_available'
                and t.kind = 'cashout_paid'), 0)::bigint,
    am.setting_text('pricing.currency')
  from gated g;
end $$;

-- ======================================================== invariants
create or replace function am.check_invariants()
returns table (name text, ok boolean, detail text) language plpgsql stable as $$
begin
  return query select 'ledger_sums_to_zero'::text,
    (select coalesce(sum(amount),0) = 0 from am.ledger_entries),
    'total of every entry in the ledger: ' ||
      (select coalesce(sum(amount),0)::text from am.ledger_entries);

  return query select 'every_txn_balanced'::text,
    not exists (select 1 from am.ledger_entries group by txn_id having sum(amount) <> 0),
    coalesce((select string_agg(txn_id::text, ',') from (
       select txn_id from am.ledger_entries group by txn_id having sum(amount) <> 0) q), 'none');

  return query select 'no_negative_tutor_available'::text,
    not exists (select 1 from am.ledger_entries where account='tutor_available'
                 group by owner_id having sum(amount) < 0),
    'mentors with negative withdrawable balance';

  return query select 'no_negative_tutor_pending'::text,
    not exists (select 1 from am.ledger_entries where account='tutor_pending'
                 group by owner_id having sum(amount) < 0), '';

  return query select 'no_negative_escrow'::text,
    not exists (select 1 from am.ledger_entries where account='escrow' and enrolment_id is not null
                 group by enrolment_id having sum(amount) < 0), '';

  return query select 'no_orphan_entries'::text,
    not exists (select 1 from am.ledger_entries le
                 left join am.ledger_txns t on t.id = le.txn_id where t.id is null), '';
end $$;
