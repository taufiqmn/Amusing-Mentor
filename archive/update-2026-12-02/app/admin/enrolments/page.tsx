import { adminDb } from '../_lib/db';
import { Table, Empty, Badge, bdt, taka, when } from '../_ui';
import { ActionButton } from '../_ui/ActionButton';

export const dynamic = 'force-dynamic';

export default async function Enrolments({
  searchParams,
}: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const sp = await searchParams;
  const db = adminDb();
  let query = db.from('v_enrolments').select('*')
    .order('created_at', { ascending: false }).limit(100);
  if (sp.status) query = query.eq('status', sp.status);
  if (sp.q) query = query.ilike('course_code', `%${sp.q}%`);
  const { data: rows } = await query;

  return (
    <div className="space-y-4">
      <div className="flex gap-2 text-sm">
        {['', 'trial', 'awaiting_payment', 'active', 'completed', 'refunded', 'cancelled'].map((s) => (
          <a key={s || 'all'} href={s ? `/admin/enrolments?status=${s}` : '/admin/enrolments'}
             className={`rounded px-2 py-1 ${sp.status === s || (!sp.status && !s)
               ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>
            {s ? s.replace(/_/g, ' ') : 'all'}
          </a>
        ))}
      </div>

      <Table head={['Student / Mentor', 'Course', 'Trial', 'Classes', 'Money', 'State', 'Actions']}>
        {(rows ?? []).map((e) => (
          <tr key={e.id} className="align-top">
            <td className="px-3 py-2">
              <div className="font-medium text-slate-900">{e.student_name}</div>
              <div className="text-xs text-slate-500">→ {e.mentor_name}</div>
              <div className="text-[10px] text-slate-400">{when(e.created_at)}</div>
            </td>
            <td className="px-3 py-2">
              <div>{e.course_code}</div>
              <div className="text-xs text-slate-400">{e.university}</div>
            </td>
            <td className="px-3 py-2 text-xs">
              <div className={e.trial_classes_used >= e.trial_classes_allowed
                ? 'text-slate-400' : 'text-violet-700 font-medium'}>
                {e.trial_classes_used}/{e.trial_classes_allowed} used
              </div>
              {e.trial_expires_at ? (
                <div className="text-[10px] text-slate-400">expires {when(e.trial_expires_at)}</div>
              ) : null}
            </td>
            <td className="px-3 py-2 text-xs">
              <div>{e.sessions_delivered}/{e.total_classes} delivered</div>
              <div className="text-slate-400">{e.sessions_total} scheduled</div>
            </td>
            <td className="px-3 py-2 text-xs tabular-nums">
              <div>{taka(e.price)} · fee {e.fee_percent}%</div>
              <div className="text-slate-500">escrow {bdt(e.escrow_poisha)}</div>
              <div className="text-slate-500">
                mentor held {bdt(e.mentor_pending_poisha)} · released {bdt(e.mentor_released_poisha)}
              </div>
            </td>
            <td className="px-3 py-2"><Badge state={e.status} /></td>
            <td className="px-3 py-2">
              <div className="flex flex-col gap-1">
                <ActionButton action="enrolment.grant_trial" label="Grant trial class"
                  revalidate="/admin/enrolments" values={{ p_enrolment: e.id }}
                  fields={[
                    { name: 'p_extra', label: 'Extra classes', type: 'number', required: true },
                    { name: 'p_reason', label: 'Reason', required: true },
                  ]} />
                <ActionButton action="enrolment.invoice" label="New invoice"
                  revalidate="/admin/enrolments" values={{ p_enrolment: e.id, p_installment: 1 }} />
                {e.status === 'active' ? (
                  <>
                    <ActionButton action="enrolment.complete" label="Mark complete" tone="primary"
                      revalidate="/admin/enrolments" values={{ p_enrolment: e.id }}
                      confirm="Completing releases every held taka to the mentor. Continue?"
                      fields={[{ name: 'p_reason', label: 'Reason' }]} />
                    <ActionButton action="refund.request" label="Refund" tone="danger"
                      revalidate="/admin/enrolments" values={{ p_enrolment: e.id }}
                      fields={[
                        { name: 'p_amount_bdt', label: 'Amount (BDT)', type: 'number', required: true },
                        { name: 'p_reason', label: 'Reason', required: true },
                        { name: 'p_category', label: 'Category', placeholder: 'quality' },
                        { name: 'p_as_credit', label: 'As platform credit', type: 'checkbox' },
                      ]} />
                  </>
                ) : null}
              </div>
            </td>
          </tr>
        ))}
        {!rows?.length ? <Empty>No enrolments match.</Empty> : null}
      </Table>
    </div>
  );
}
