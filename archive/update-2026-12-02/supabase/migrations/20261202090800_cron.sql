-- =====================================================================
-- 009 · SCHEDULED JOBS
-- Needs pg_cron (Supabase: Database → Extensions → enable "pg_cron").
-- If pg_cron is not available this migration does nothing; call the
-- functions from a Vercel cron route instead (see docs/APPLY.md).
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron not installed - schedule these from Vercel cron instead';
    return;
  end if;

  -- release earnings whose dispute window has closed, every 15 minutes
  perform cron.schedule(
    'am_settle_due', '*/15 * * * *',
    $job$ select am.settle_due(); $job$);

  -- revoke provisional access that was never reconciled, hourly
  perform cron.schedule(
    'am_expire_provisional', '7 * * * *',
    $job$ select am.expire_provisional_payments(); $job$);

  -- expire stale invoices, hourly
  perform cron.schedule(
    'am_expire_invoices', '13 * * * *',
    $job$ update am.invoices set state = 'expired'
           where state = 'open' and expires_at < now(); $job$);

  -- nightly invariant check; anything false here means stop and investigate
  perform cron.schedule(
    'am_check_invariants', '0 2 * * *',
    $job$ insert into am.admin_actions(action, target_type, after_state, reason)
          select 'ledger.invariant_check', 'system',
                 jsonb_agg(jsonb_build_object('name', name, 'ok', ok, 'detail', detail)),
                 case when bool_and(ok) then 'all invariants hold'
                      else 'INVARIANT VIOLATED - investigate immediately' end
            from am.check_invariants(); $job$);
exception when others then
  raise notice 'could not schedule jobs: %', sqlerrm;
end $$;

-- Callable wrapper for a Vercel cron route, so the same jobs can run
-- without pg_cron. Protect the route with a shared secret.
create or replace function am.run_scheduled_jobs()
returns jsonb language plpgsql security definer set search_path = am, public as $$
declare v_settled jsonb; v_expired int; v_invoices int; v_inv jsonb;
begin
  v_settled := am.settle_due();
  v_expired := am.expire_provisional_payments();

  update am.invoices set state = 'expired'
   where state = 'open' and expires_at < now();
  get diagnostics v_invoices = row_count;

  select jsonb_agg(jsonb_build_object('name', name, 'ok', ok)) into v_inv
    from am.check_invariants();

  return jsonb_build_object(
    'settled', v_settled, 'provisional_expired', v_expired,
    'invoices_expired', v_invoices, 'invariants', v_inv,
    'ran_at', now());
end $$;
