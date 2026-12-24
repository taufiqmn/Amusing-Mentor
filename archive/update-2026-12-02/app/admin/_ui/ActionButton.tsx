'use client';

import { useState, useTransition } from 'react';
import { runAction, type ActionName } from '../_lib/actions';

type Field = { name: string; label: string; type?: 'text' | 'number' | 'checkbox'; required?: boolean; placeholder?: string };

export function ActionButton({
  action, values = {}, label, fields = [], confirm, tone = 'default', revalidate,
}: {
  action: ActionName;
  values?: Record<string, unknown>;
  label: string;
  fields?: Field[];
  confirm?: string;
  tone?: 'default' | 'primary' | 'danger';
  revalidate?: string;
}) {
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const tones = {
    default: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
    primary: 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700',
    danger: 'border-red-600 bg-red-600 text-white hover:bg-red-700',
  };

  const fire = () => {
    if (confirm && !window.confirm(confirm)) return;
    setError(null);
    start(async () => {
      const res = await runAction(action, { ...values, ...extra }, revalidate);
      if (!res.ok) setError(res.error);
      else { setOpen(false); setExtra({}); }
    });
  };

  if (fields.length && !open) {
    return (
      <button onClick={() => setOpen(true)}
        className={`rounded border px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>
        {label}
      </button>
    );
  }

  return (
    <div className={fields.length ? 'space-y-1 rounded border border-slate-200 bg-slate-50 p-2' : ''}>
      {fields.map((f) => (
        <div key={f.name}>
          <label className="block text-[10px] font-medium uppercase text-slate-500">{f.label}</label>
          {f.type === 'checkbox' ? (
            <input type="checkbox"
              onChange={(e) => setExtra((s) => ({ ...s, [f.name]: e.target.checked }))} />
          ) : (
            <input
              type={f.type ?? 'text'} placeholder={f.placeholder} required={f.required}
              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              onChange={(e) => setExtra((s) => ({
                ...s, [f.name]: f.type === 'number' ? Number(e.target.value) : e.target.value,
              }))} />
          )}
        </div>
      ))}
      {error ? <p className="text-[11px] text-red-600">{error}</p> : null}
      <div className="flex gap-1">
        <button onClick={fire} disabled={pending}
          className={`rounded border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${tones[tone]}`}>
          {pending ? 'Working…' : label}
        </button>
        {fields.length ? (
          <button onClick={() => { setOpen(false); setError(null); }}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600">
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}
