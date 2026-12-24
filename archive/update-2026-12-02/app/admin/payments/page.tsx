import { adminDb } from '../_lib/db';
import { Table, Empty, Badge, Checks, taka, when } from '../_ui';
import { ActionButton } from '../_ui/ActionButton';

export const dynamic = 'force-dynamic';

export default async function Payments({
  searchParams,
}: { searchParams: Promise<{ state?: string }> }) {
  const sp = await searchParams;
  const db = adminDb();
  let q = db.from('v_payment_queue').select('*').order('created_at', { ascending: false }).limit(100);
  if (sp.state) q = q.eq('state', sp.state);
  else q = q.in('state', ['submitted', 'under_review', 'flagged', 'provisional']);
  const { data: rows } = await q;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-2 text-sm">
          {['', 'submitted', 'under_review', 'flagged', 'provisional', 'verified', 'rejected'].map((s) => (
            <a key={s || 'open'} href={s ? `/admin/payments?state=${s}` : '/admin/payments'}
               className={`rounded px-2 py-1 ${sp.state === s || (!sp.state && !s)
                 ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>
              {s ? s.replace(/_/g, ' ') : 'needs review'}
            </a>
          ))}
        </div>
        <div className="flex gap-2">
          <ActionButton
            action="payment.import" label="Import a bKash receipt" tone="primary"
            revalidate="/admin/payments"
            fields={[
              { name: 'p_trxid', label: 'TrxID', required: true },
              { name: 'p_amount', label: 'Amount (BDT)', type: 'number', required: true },
              { name: 'p_sender', label: 'Sender number' },
              { name: 'p_received_at', label: 'Received at (ISO)', placeholder: new Date().toISOString() },
            ]} />
          <ActionButton action="payment.expire_provisional" label="Expire stale provisional"
            revalidate="/admin/payments"
            confirm="Revoke access for any provisional payment whose window has passed?" />
        </div>
      </div>

      <Table head={['Student', 'Course', 'TrxID', 'Amount', 'Checks', 'State', 'Claimed', 'Actions']}>
        {(rows ?? []).map((p) => {
          const amountOk = p.amount === p.invoice_amount;
          return (
            <tr key={p.id} className="align-top">
              <td className="px-3 py-2">
                <div className="font-medium text-slate-900">{p.student_name}</div>
                <div className="text-xs text-slate-400">{p.university}</div>
              </td>
              <td className="px-3 py-2 text-slate-700">{p.course_code}</td>
              <td className="px-3 py-2">
                <code className="text-xs">{p.trxid_norm}</code>
                <div className="text-xs text-slate-400">{p.sender_msisdn ?? 'no sender'}</div>
                {p.statement_matched
                  ? <div className="text-xs text-emerald-600">matched statement</div>
                  : <div className="text-xs text-amber-600">not in statement</div>}
              </td>
              <td className="px-3 py-2 tabular-nums">
                <div className={amountOk ? '' : 'text-red-600 font-medium'}>{taka(p.amount)}</div>
                {!amountOk ? (
                  <div className="text-xs text-slate-400">invoice {taka(p.invoice_amount)}</div>
                ) : null}
              </td>
              <td className="px-3 py-2">
                <Checks checks={p.checks} />
                <div className="mt-0.5 text-[10px] text-slate-400">
                  {p.checks_passed}/{p.checks_total} passed
                </div>
              </td>
              <td className="px-3 py-2">
                <Badge state={p.state} />
                {p.provisional_until ? (
                  <div className="text-[10px] text-amber-600">until {when(p.provisional_until)}</div>
                ) : null}
              </td>
              <td className="px-3 py-2 text-xs text-slate-500">{when(p.claimed_at)}</td>
              <td className="px-3 py-2">
                {['submitted', 'under_review', 'flagged', 'provisional'].includes(p.state) ? (
                  <div className="flex flex-col gap-1">
                    <ActionButton action="payment.verify" tone="primary" label="Verify"
                      revalidate="/admin/payments" values={{ p_payment: p.id }}
                      confirm={p.statement_matched ? undefined
                        : 'This TrxID is NOT in your received-payments record. Verify anyway?'}
                      fields={[{ name: 'p_note', label: 'Note' }]} />
                    <ActionButton action="payment.reject" tone="danger" label="Reject"
                      revalidate="/admin/payments" values={{ p_payment: p.id }}
                      fields={[{ name: 'p_reason', label: 'Reason', required: true }]} />
                  </div>
                ) : <span className="text-xs text-slate-400">—</span>}
              </td>
            </tr>
          );
        })}
        {!rows?.length ? <Empty>Nothing waiting. </Empty> : null}
      </Table>
    </div>
  );
}
