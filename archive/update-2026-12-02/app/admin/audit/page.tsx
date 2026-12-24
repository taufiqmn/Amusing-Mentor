import { adminDb } from '../_lib/db';
import { Table, Empty, bdt, when } from '../_ui';

export const dynamic = 'force-dynamic';

export default async function Audit({
  searchParams,
}: { searchParams: Promise<{ action?: string }> }) {
  const sp = await searchParams;
  const db = adminDb();

  let q = db.from('admin_actions').select('*').order('at', { ascending: false }).limit(200);
  if (sp.action) q = q.eq('action', sp.action);
  const [{ data: rows }, { data: actors }] = await Promise.all([
    q,
    db.from('profiles').select('id, display_name, role'),
  ]);
  const names = new Map((actors ?? []).map((a) => [a.id, a.display_name ?? a.id.slice(0, 8)]));

  return (
    <div className="space-y-4">
      <p className="rounded border border-slate-200 bg-white p-3 text-xs text-slate-600">
        Every money movement, settings change and approval is recorded here with who did it and why.
        This table is the evidence you produce if a mentor disputes a payout or a university asks
        what happened on an account.
      </p>
      <Table head={['When', 'Who', 'Action', 'Target', 'Amount', 'Reason']}>
        {(rows ?? []).map((a) => (
          <tr key={a.id}>
            <td className="px-3 py-2 text-xs text-slate-500">{when(a.at)}</td>
            <td className="px-3 py-2 text-sm">
              {a.actor_id ? names.get(a.actor_id) ?? a.actor_id.slice(0, 8) : 'system'}
              <div className="text-[10px] uppercase text-slate-400">{a.actor_role ?? ''}</div>
            </td>
            <td className="px-3 py-2">
              <a href={`/admin/audit?action=${a.action}`}>
                <code className="text-xs text-blue-700">{a.action}</code>
              </a>
            </td>
            <td className="px-3 py-2 text-xs text-slate-500">
              {a.target_type}
              <div className="text-[10px]">{a.target_id?.slice(0, 8)}</div>
            </td>
            <td className="px-3 py-2 text-xs tabular-nums">{a.amount ? bdt(a.amount) : '—'}</td>
            <td className="px-3 py-2 text-xs text-slate-600">{a.reason ?? '—'}</td>
          </tr>
        ))}
        {!rows?.length ? <Empty>No actions recorded yet.</Empty> : null}
      </Table>
    </div>
  );
}
