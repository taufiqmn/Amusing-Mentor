'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { runAction } from '../_lib/actions';

type Setting = {
  key: string; category: string; label: string; description: string | null;
  value_type: 'int' | 'decimal' | 'bool' | 'text' | 'enum' | 'json';
  default_value: unknown; min_value: number | null; max_value: number | null;
  enum_options: string[] | null; unit: string | null;
  scopable: boolean; is_dangerous: boolean;
};
type Value = { key: string; scope: string; scope_id: string | null; value: unknown };

export function SettingsEditor({
  catalogue, values, universities, scope, scopeId,
}: {
  catalogue: Setting[]; values: Value[];
  universities: { id: string; slug: string; name: string }[];
  scope: 'global' | 'university'; scopeId: string | null;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState('');
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ key: string; text: string; bad?: boolean } | null>(null);

  const effective = useMemo(() => {
    const m = new Map<string, { value: unknown; overridden: boolean }>();
    for (const s of catalogue) m.set(s.key, { value: s.default_value, overridden: false });
    for (const v of values.filter((v) => v.scope === 'global')) {
      m.set(v.key, { value: v.value, overridden: true });
    }
    if (scope === 'university' && scopeId) {
      for (const v of values.filter((v) => v.scope === 'university' && v.scope_id === scopeId)) {
        m.set(v.key, { value: v.value, overridden: true });
      }
    }
    return m;
  }, [catalogue, values, scope, scopeId]);

  const categories = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = catalogue.filter(
      (s) => !q || s.key.toLowerCase().includes(q) || s.label.toLowerCase().includes(q),
    );
    const by: Record<string, Setting[]> = {};
    for (const s of list) (by[s.category] ??= []).push(s);
    return by;
  }, [catalogue, filter]);

  const save = (s: Setting, raw: unknown) => {
    let value: unknown = raw;
    if (s.value_type === 'int' || s.value_type === 'decimal') value = Number(raw);
    if (s.value_type === 'bool') value = Boolean(raw);
    if (s.value_type === 'json') {
      try { value = JSON.parse(String(raw)); }
      catch { setMsg({ key: s.key, text: 'not valid JSON', bad: true }); return; }
    }
    if (s.is_dangerous &&
        !window.confirm(`"${s.label}" changes how money or access behaves.\n\nChange it?`)) return;

    start(async () => {
      const res = await runAction('setting.set', {
        p_key: s.key,
        p_value: JSON.stringify(value),
        p_scope: scope,
        p_scope_id: scope === 'global' ? undefined : scopeId,
        p_reason: 'changed from admin panel',
      }, '/admin/settings');
      setMsg(res.ok ? { key: s.key, text: 'saved' } : { key: s.key, text: res.error, bad: true });
      if (res.ok) router.refresh();
    });
  };

  const reset = (s: Setting) => {
    start(async () => {
      await runAction('setting.reset', {
        p_key: s.key, p_scope: scope,
        p_scope_id: scope === 'global' ? undefined : scopeId,
      }, '/admin/settings');
      setMsg({ key: s.key, text: 'reset to default' });
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
        <input
          placeholder="Search settings…" value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-64 rounded border border-slate-300 px-3 py-1.5 text-sm" />
        <div className="flex items-center gap-2 text-sm">
          <span className="text-slate-500">Scope:</span>
          <select
            className="rounded border border-slate-300 px-2 py-1.5 text-sm"
            value={scope === 'global' ? 'global' : `university:${scopeId}`}
            onChange={(e) => {
              const v = e.target.value;
              router.push(v === 'global'
                ? '/admin/settings'
                : `/admin/settings?scope=university&scope_id=${v.split(':')[1]}`);
            }}>
            <option value="global">Everywhere (global)</option>
            {universities.map((u) => (
              <option key={u.id} value={`university:${u.id}`}>{u.name} only</option>
            ))}
          </select>
        </div>
        {scope === 'university' ? (
          <p className="text-xs text-amber-700">
            Editing one university. Settings you don&apos;t override here fall back to global.
          </p>
        ) : null}
      </div>

      {Object.entries(categories).map(([cat, items]) => (
        <section key={cat} className="rounded-lg border border-slate-200 bg-white">
          <h3 className="border-b border-slate-200 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
            {cat}
          </h3>
          <div className="divide-y divide-slate-100">
            {items.map((s) => {
              const eff = effective.get(s.key);
              const cur = eff?.value;
              const disabled = scope === 'university' && !s.scopable;
              return (
                <div key={s.key} className="flex flex-wrap items-start gap-4 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">{s.label}</span>
                      {eff?.overridden ? (
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                          overridden
                        </span>
                      ) : null}
                      {s.is_dangerous ? (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                          sensitive
                        </span>
                      ) : null}
                    </div>
                    <code className="text-[11px] text-slate-400">{s.key}</code>
                    {s.description ? (
                      <p className="mt-0.5 text-xs text-slate-600">{s.description}</p>
                    ) : null}
                    {msg?.key === s.key ? (
                      <p className={`mt-1 text-xs ${msg.bad ? 'text-red-600' : 'text-emerald-600'}`}>
                        {msg.text}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex w-64 shrink-0 items-center gap-2">
                    <Control setting={s} value={cur} disabled={disabled || pending} onSave={save} />
                    {s.unit ? <span className="text-xs text-slate-400">{s.unit}</span> : null}
                  </div>

                  <div className="w-20 shrink-0">
                    {eff?.overridden ? (
                      <button onClick={() => reset(s)} disabled={pending}
                        className="text-xs text-slate-500 underline hover:text-slate-800">
                        reset
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Control({ setting: s, value, disabled, onSave }: {
  setting: Setting; value: unknown; disabled: boolean;
  onSave: (s: Setting, v: unknown) => void;
}) {
  const [draft, setDraft] = useState<string>(
    s.value_type === 'json' ? JSON.stringify(value) : String(value ?? ''),
  );

  if (s.value_type === 'bool') {
    return (
      <button
        disabled={disabled}
        onClick={() => onSave(s, !value)}
        className={`relative h-6 w-11 rounded-full transition ${
          value ? 'bg-emerald-500' : 'bg-slate-300'} disabled:opacity-50`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
          value ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    );
  }

  if (s.value_type === 'enum') {
    return (
      <select
        disabled={disabled} value={String(value ?? '')}
        onChange={(e) => onSave(s, e.target.value)}
        className="w-full rounded border border-slate-300 px-2 py-1 text-sm disabled:opacity-50">
        {(s.enum_options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }

  return (
    <div className="flex w-full gap-1">
      <input
        disabled={disabled} value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') onSave(s, draft); }}
        type={s.value_type === 'int' || s.value_type === 'decimal' ? 'number' : 'text'}
        min={s.min_value ?? undefined} max={s.max_value ?? undefined}
        className="w-full rounded border border-slate-300 px-2 py-1 text-sm disabled:opacity-50" />
      <button
        disabled={disabled || draft === (s.value_type === 'json' ? JSON.stringify(value) : String(value ?? ''))}
        onClick={() => onSave(s, draft)}
        className="rounded border border-blue-600 bg-blue-600 px-2 py-1 text-xs text-white disabled:opacity-30">
        save
      </button>
    </div>
  );
}
