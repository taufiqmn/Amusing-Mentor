import { adminDb } from './_lib/db';
import { Card, bdt, taka } from './_ui';
import { ActionButton } from './_ui/ActionButton';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const db = adminDb();
  const { data: k } = await db.from('v_dashboard').select('*').single();
  const { data: days } = await db.from('v_daily_receipts').select('*').limit(7);

  const capPressure = k && k.daily_cap_bdt > 0
    ? k.received_today_bdt / k.daily_cap_bdt : 0;

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Needs you now</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Card title="Payments to review" value={k?.payments_awaiting ?? 0}
                tone={(k?.payments_awaiting ?? 0) > 0 ? 'warn' : 'default'} />
          <Card title="Provisional access" value={k?.payments_provisional ?? 0}
                hint="granted before reconciliation"
                tone={(k?.payments_provisional ?? 0) > 0 ? 'warn' : 'default'} />
          <Card title="Cash-outs to approve" value={k?.cashouts_awaiting ?? 0}
                tone={(k?.cashouts_awaiting ?? 0) > 0 ? 'warn' : 'default'} />
          <Card title="Cash-outs to send" value={k?.cashouts_to_pay ?? 0}
                tone={(k?.cashouts_to_pay ?? 0) > 0 ? 'danger' : 'default'} />
          <Card title="Refunds pending" value={k?.refunds_awaiting ?? 0} />
          <Card title="Classes to settle" value={k?.sessions_awaiting_settlement ?? 0}
                hint={<ActionButton action="settle.due" label="Settle all due now" tone="primary" />} />
          <Card title="Active enrolments" value={k?.enrolments_active ?? 0} />
          <Card title="On trial" value={k?.enrolments_trial ?? 0} />
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Money</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Card title="Held in escrow" value={bdt(k?.escrow_poisha)}
                hint="students' money, not yet earned" />
          <Card title="Mentor earnings held" value={bdt(k?.mentor_pending_poisha)}
                hint="earned, not yet withdrawable" />
          <Card title="Mentor withdrawable" value={bdt(k?.mentor_available_poisha)} />
          <Card title="Platform revenue" value={bdt(k?.platform_revenue_poisha)} tone="good" />
          <Card title="Cash-out liability" value={bdt(k?.cashout_liability_poisha)}
                hint="requested or approved, not yet sent" />
          <Card title="Received today" value={taka(k?.received_today_bdt)}
                hint={`cap ${taka(k?.daily_cap_bdt)}`}
                tone={capPressure > 0.8 ? 'danger' : capPressure > 0.5 ? 'warn' : 'default'} />
          <Card title="Active mentors" value={k?.mentors_active ?? 0} />
        </div>
        {capPressure > 0.8 ? (
          <p className="mt-2 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
            You are close to the daily bKash receiving cap. New payments today may fail.
            Stagger payment windows, switch students to instalments, or raise the cap in
            Settings once your merchant account is live.
          </p>
        ) : null}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Receipts, last 7 days</h2>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          {(days ?? []).map((d) => (
            <div key={d.day} className="flex items-center gap-3 py-1 text-sm">
              <span className="w-28 text-slate-500">{d.day}</span>
              <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100">
                <div className={`h-3 ${d.cap_hit ? 'bg-red-500' : 'bg-blue-500'}`}
                     style={{ width: `${Math.min(100, (d.total_bdt / Math.max(d.cap_bdt, 1)) * 100)}%` }} />
              </div>
              <span className="w-24 text-right tabular-nums">{taka(d.total_bdt)}</span>
              <span className="w-16 text-right text-xs text-slate-400">{d.payments} pmt</span>
            </div>
          ))}
          {!days?.length ? <p className="text-sm text-slate-500">No verified payments yet.</p> : null}
        </div>
      </section>
    </div>
  );
}
