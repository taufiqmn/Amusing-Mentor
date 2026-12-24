'use server';

import { revalidatePath } from 'next/cache';
import { adminDb } from './db';
import { requireAdmin } from './guard';

/**
 * Allowlist of database functions the admin panel may call.
 * The client never names a function directly — it names an action from this
 * map. Anything not listed here is unreachable from the browser.
 *
 *   minRole  — who may run it
 *   args     — argument names, in the order the SQL function expects
 *   actorArg — which argument receives the signed-in admin's id
 */
const ACTIONS = {
  'payment.verify':        { fn: 'verify_payment',        minRole: 'admin',     args: ['p_payment', 'p_note'], actorArg: 'p_actor' },
  'payment.reject':        { fn: 'reject_payment',        minRole: 'admin',     args: ['p_payment', 'p_reason'], actorArg: 'p_actor' },
  'payment.import':        { fn: 'import_received_payment', minRole: 'admin',   args: ['p_trxid', 'p_amount', 'p_sender', 'p_received_at', 'p_source'], actorArg: 'p_actor' },
  'payment.expire_provisional': { fn: 'expire_provisional_payments', minRole: 'admin', args: [] },

  'cashout.approve':       { fn: 'approve_cashout',       minRole: 'admin',     args: ['p_id', 'p_note'], actorArg: 'p_actor' },
  'cashout.reject':        { fn: 'reject_cashout',        minRole: 'admin',     args: ['p_id', 'p_reason'], actorArg: 'p_actor' },
  'cashout.mark_paid':     { fn: 'mark_cashout_paid',     minRole: 'admin',     args: ['p_id', 'p_provider_trxid'], actorArg: 'p_actor' },

  'refund.request':        { fn: 'request_refund',        minRole: 'admin',     args: ['p_enrolment', 'p_amount_bdt', 'p_reason', 'p_category', 'p_as_credit'], actorArg: 'p_actor' },
  'refund.approve':        { fn: 'approve_refund',        minRole: 'admin',     args: ['p_id', 'p_note'], actorArg: 'p_actor' },
  'refund.reject':         { fn: 'reject_refund',         minRole: 'admin',     args: ['p_id', 'p_reason'], actorArg: 'p_actor' },

  'enrolment.grant_trial': { fn: 'grant_trial_classes',   minRole: 'admin',     args: ['p_enrolment', 'p_extra', 'p_reason'], actorArg: 'p_actor' },
  'enrolment.complete':    { fn: 'complete_enrolment',    minRole: 'admin',     args: ['p_enrolment', 'p_reason'], actorArg: 'p_actor' },
  'enrolment.invoice':     { fn: 'create_invoice',        minRole: 'admin',     args: ['p_enrolment', 'p_installment'], actorArg: 'p_actor' },

  'session.deliver':       { fn: 'deliver_session',       minRole: 'moderator', args: ['p_session', 'p_verified_min'], actorArg: 'p_actor' },
  'session.settle':        { fn: 'settle_session',        minRole: 'admin',     args: ['p_session'], actorArg: 'p_actor' },
  'settle.due':            { fn: 'settle_due',            minRole: 'admin',     args: [] },

  'ledger.reverse':        { fn: 'reverse_txn',           minRole: 'owner',     args: ['p_txn', 'p_reason'], actorArg: 'p_actor' },

  'setting.set':           { fn: 'set_setting',           minRole: 'admin',     args: ['p_key', 'p_value', 'p_scope', 'p_scope_id', 'p_reason'], actorArg: 'p_actor' },
  'setting.reset':         { fn: 'reset_setting',         minRole: 'admin',     args: ['p_key', 'p_scope', 'p_scope_id'] },
} as const;

export type ActionName = keyof typeof ACTIONS;
export type ActionResult = { ok: true; data: unknown } | { ok: false; error: string };

export async function runAction(
  name: ActionName,
  values: Record<string, unknown> = {},
  revalidate = '/admin',
): Promise<ActionResult> {
  const spec = ACTIONS[name];
  if (!spec) return { ok: false, error: `unknown action: ${name}` };

  const admin = await requireAdmin(spec.minRole as 'admin' | 'moderator');

  const payload: Record<string, unknown> = {};
  for (const key of spec.args) {
    if (values[key] !== undefined && values[key] !== '') payload[key] = values[key];
  }
  if ('actorArg' in spec && spec.actorArg) payload[spec.actorArg as string] = admin.id;

  const { data, error } = await adminDb().rpc(spec.fn, payload);

  if (error) {
    // Database exceptions carry the business rule that was violated; show it.
    return { ok: false, error: error.message };
  }
  revalidatePath(revalidate);
  return { ok: true, data };
}
