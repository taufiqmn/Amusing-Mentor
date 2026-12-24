import { requireAdmin } from './_lib/guard';
import { Nav } from './_ui';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin('moderator');
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="font-semibold text-slate-900">✦ Amusing Mentor · Admin</div>
        <div className="text-xs text-slate-500">
          {admin.display_name ?? 'Admin'} · <span className="uppercase">{admin.role}</span>
        </div>
      </header>
      <Nav current="" />
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  );
}
