import { adminDb } from '../_lib/db';
import { Table, Empty, Badge, bdt, when } from '../_ui';
import { ActionButton } from '../_ui/ActionButton';

export const dynamic = 'force-dynamic';

export default async function Cashouts() {
  const db = adminDb();
  const [{ data: rows }, { data: wallets }] = await Promise.all([
    db.from('v_cashout_queue').select('*').order('requested_at', { ascending: false }).limit(100),
    db.from('v_mentor_wallets').select('*').order('available_now', { ascending: false }).limit(25),
  ]);

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Cash-out requests</h2>
        <Table head={['Mentor', 'Amount', 'Destination', 'Wallet', 'State', 'Requested', 'Actions']}>
          {(rows ?? []).map((c) => (
            <tr key={c.id} className="align-top">
              <td className="px-3 py-2">
                <div className="font-medium text-slate-900">{c.mentor_name}</div>
                <div className="text-xs text-slate-400">
                  {c.university} · {c.completed_sessions} classes taught
                </div>
              </td>
              <td className="px-3 py-2 font-medium tabular-nums">{bdt(c.amount_poisha)}</td>
              <td className="px-3 py-2 text-sm">{c.destination ?? c.payout_msisdn ?? '—'}</td>
              <td className="px-3 py-2 text-xs text-slate-600">
                <div>now {bdt(c.available_now)}</div>
                <div className="text-slate-400">held {bdt(c.pending)}</div>
              </td>
              <td className="px-3 py-2">
                <Badge state={c.state} />
                {c.provider_trxid ? (
                  <div className="text-[10px] text-slate-400">{c.provider_trxid}</div>
                ) : null}
              </td>
              <td className="px-3 py-2 text-xs text-slate-500">{when(c.requested_at)}</td>
              <td className="px-3 py-2">
                <div className="flex flex-col gap-1">
                  {c.state === 'requested' ? (
                    <>
                      <ActionButton action="cashout.approve" tone="primary" label="Approve"
                        revalidate="/admin/cashouts" values={{ p_id: c.id }}
                        fields={[{ name: 'p_note', label: 'Note' }]} />
                      <ActionButton action="cashout.reject" tone="danger" label="Reject"
                        revalidate="/admin/cashouts" values={{ p_id: c.id }}
                        fields={[{ name: 'p_reason', label: 'Reason', required: true }]} />
                    </>
                  ) : null}
                  {c.state === 'approved' ? (
                    <ActionButton action="cashout.mark_paid" tone="primary" label="Mark sent"
                      revalidate="/admin/cashouts" values={{ p_id: c.id }}
                      confirm={`Confirm you have sent ${bdt(c.amount_poisha)} to ${c.destination ?? c.payout_msisdn}.`}
                      fields={[{ name: 'p_provider_trxid', label: 'bKash TrxID', required: true }]} />
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
          {!rows?.length ? <Empty>No cash-out requests.</Empty> : null}
        </Table>
        <p className="mt-2 text-xs text-slate-500">
          If segregation of duties is on, the admin who approved a request cannot also mark it sent.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Mentor wallets</h2>
        <Table head={['Mentor', 'Withdrawable now', 'Locked to open courses', 'Held', 'Lifetime earned', 'Lifetime paid']}>
          {(wallets ?? []).map((w) => (
            <tr key={w.mentor_id}>
              <td className="px-3 py-2 font-medium">{w.display_name}</td>
              <td className="px-3 py-2 tabular-nums">{bdt(w.available_now)}</td>
              <td className="px-3 py-2 tabular-nums text-slate-500">{bdt(w.locked_until_complete)}</td>
              <td className="px-3 py-2 tabular-nums text-slate-500">{bdt(w.pending)}</td>
              <td className="px-3 py-2 tabular-nums">{bdt(w.lifetime_earned)}</td>
              <td className="px-3 py-2 tabular-nums">{bdt(w.lifetime_paid)}</td>
            </tr>
          ))}
          {!wallets?.length ? <Empty>No mentors yet.</Empty> : null}
        </Table>
      </section>
    </div>
  );
}
