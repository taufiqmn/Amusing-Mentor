import Link from 'next/link';
import type { ReactNode } from 'react';

export const bdt = (poisha: number | null | undefined) =>
  poisha == null ? '—' : `৳${(poisha / 100).toLocaleString('en-BD', { minimumFractionDigits: 2 })}`;

export const taka = (amount: number | null | undefined) =>
  amount == null ? '—' : `৳${amount.toLocaleString('en-BD')}`;

export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' }) : '—';

export function Card({ title, value, hint, tone = 'default' }: {
  title: string; value: ReactNode; hint?: ReactNode;
  tone?: 'default' | 'warn' | 'danger' | 'good';
}) {
  const tones = {
    default: 'border-slate-200 bg-white',
    good: 'border-emerald-200 bg-emerald-50',
    warn: 'border-amber-300 bg-amber-50',
    danger: 'border-red-300 bg-red-50',
  };
  return (
    <div className={`rounded-lg border p-4 ${tones[tone]}`}>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

export function Badge({ state }: { state: string }) {
  const map: Record<string, string> = {
    verified: 'bg-emerald-100 text-emerald-800', paid: 'bg-emerald-100 text-emerald-800',
    executed: 'bg-emerald-100 text-emerald-800', completed: 'bg-emerald-100 text-emerald-800',
    active: 'bg-blue-100 text-blue-800', approved: 'bg-blue-100 text-blue-800',
    provisional: 'bg-amber-100 text-amber-800', under_review: 'bg-amber-100 text-amber-800',
    requested: 'bg-amber-100 text-amber-800', submitted: 'bg-amber-100 text-amber-800',
    trial: 'bg-violet-100 text-violet-800',
    flagged: 'bg-red-100 text-red-800', rejected: 'bg-red-100 text-red-800',
    refunded: 'bg-red-100 text-red-800', cancelled: 'bg-slate-100 text-slate-700',
  };
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${map[state] ?? 'bg-slate-100 text-slate-700'}`}>
      {state.replace(/_/g, ' ')}
    </span>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <tr><td colSpan={99} className="px-3 py-8 text-center text-sm text-slate-500">{children}</td></tr>;
}

export function Checks({ checks }: { checks: Record<string, { ok: boolean }> }) {
  const labels: Record<string, string> = {
    c1_format: 'format', c2_unique: 'unique', c3_amount: 'amount', c4_sender: 'sender',
    c5_timing: 'timing', c6_statement: 'statement', c7_screenshot: 'screenshot', c8_account_risk: 'risk',
  };
  return (
    <div className="flex flex-wrap gap-1">
      {Object.entries(checks ?? {}).map(([k, v]) => (
        <span key={k} title={labels[k] ?? k}
          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
            v?.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
          {labels[k] ?? k}
        </span>
      ))}
    </div>
  );
}

export const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/payments', label: 'Payments' },
  { href: '/admin/cashouts', label: 'Cash-outs' },
  { href: '/admin/refunds', label: 'Refunds' },
  { href: '/admin/enrolments', label: 'Enrolments' },
  { href: '/admin/settings', label: 'Settings' },
  { href: '/admin/audit', label: 'Audit log' },
];

export function Nav({ current }: { current: string }) {
  return (
    <nav className="flex gap-1 border-b border-slate-200 bg-white px-4">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href}
          className={`border-b-2 px-3 py-3 text-sm font-medium ${
            current === n.href
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'}`}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
