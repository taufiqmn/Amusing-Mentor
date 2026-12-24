import { adminDb } from '../_lib/db';
import { SettingsEditor } from './SettingsEditor';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({
  searchParams,
}: { searchParams: Promise<{ scope?: string; scope_id?: string }> }) {
  const sp = await searchParams;
  const db = adminDb();

  const [{ data: catalogue }, { data: values }, { data: unis }] = await Promise.all([
    db.from('settings').select('*').order('category').order('sort_order'),
    db.from('setting_values').select('*'),
    db.from('universities').select('id, slug, name').eq('active', true),
  ]);

  const scope = (sp.scope ?? 'global') as 'global' | 'university';
  const scopeId = sp.scope_id ?? null;

  return (
    <SettingsEditor
      catalogue={catalogue ?? []}
      values={values ?? []}
      universities={unis ?? []}
      scope={scope}
      scopeId={scopeId}
    />
  );
}
