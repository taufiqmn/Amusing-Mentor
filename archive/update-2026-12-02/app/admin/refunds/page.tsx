import { adminDb } from '../_lib/db';
import { Table, Empty, Badge, bdt, when } from '../_ui';
import { ActionButton } from '../_ui/ActionButton';

export const dynamic = 'force-dynamic';

export default async function Refunds() {
  const db = adminDb();
  const { data: rows } = await db
    .from('v_refund_queue').select('*')
    .order('created_at', { ascending: false }).limit(100);

  return (
    <div className="space-y-4">
      <p className="rounded border border-slate-200 bg-white p-3 text-xs text-slate-600">
        Refunds are taken from unearned escrow first, then clawed back from the mentor&apos;s held
        earnings, then from platform revenue — in whatever order the <code>refund.default_source</code>
        setting specifies. The breakdown of where each taka came from is recorded on the refund.
      </p>

      <Table head={['Student', 'Course', 'Amount', 'Progress', 'Reason', 'Source breakdown', 'State', 'Actions']}>
        {(rows ?? []).map((r) => (
          <tr key={r.id} className="align-top">
            <td className="px-3 py-2">
              <div className="font-medium text-slate-900">{r.student_name}</div>
              <div className="text-xs text-slate-400">mentor: {r.mentor_name}</div>
            </td>
            <td className="px-3 py-2">
              <div>{r.course_code}</div>
              <div className="text-xs text-slate-400">{r.university}</div>
            </td>
            <td className="px-3 py-2 font-medium tabular-nums">
              {bdt(r.amount_poisha)}
              {r.as_credit ? (
                <div className="text-[10px] text-violet-600">as platform credit</div>
              ) : null}
            </td>
            <td className="px-3 py-2 text-xs text-slate-600">
              <div>{r.classes_delivered}/{r.total_classes} classes</div>
              <div className="text-slate-400">escrow {bdt(r.escrow_poisha)}</div>
            </td>
            <td className="px-3 py-2 text-xs">
              <div className="text-slate-700">{r.reason}</div>
              <div className="text-slate-400">{r.category}</div>
            </td>
            <td className="px-3 py-2 text-xs">
              {r.breakdown
                ? Object.entries(r.breakdown as Record<string, number>).map(([k, v]) => (
                    <div key={k} className="text-slate-600">
                      {k.replace(/_/g, ' ')}: {bdt(v)}
                    </div>
                  ))
                : <span className="text-slate-400">—</span>}
            </td>
            <td className="px-3 py-2">
              <Badge state={r.state} />
              <div className="text-[10px] text-slate-400">{when(r.created_at)}</div>
              {r.state === 'under_review' ? (
                <div className="text-[10px] text-amber-600">needs a second approver</div>
              ) : null}
            </td>
            <td className="px-3 py-2">
              {['requested', 'under_review', 'approved'].includes(r.state) ? (
                <div className="flex flex-col gap-1">
                  <ActionButton action="refund.approve" tone="primary" label="Approve"
                    revalidate="/admin/refunds" values={{ p_id: r.id }}
                    confirm={`Refund ${bdt(r.amount_poisha)} to ${r.student_name}?`}
                    fields={[{ name: 'p_note', label: 'Note' }]} />
                  <ActionButton action="refund.reject" tone="danger" label="Reject"
                    revalidate="/admin/refunds" values={{ p_id: r.id }}
                    fields={[{ name: 'p_reason', label: 'Reason', required: true }]} />
                </div>
              ) : <span className="text-xs text-slate-400">—</span>}
            </td>
          </tr>
        ))}
        {!rows?.length ? <Empty>No refunds requested.</Empty> : null}
      </Table>
    </div>
  );
}
