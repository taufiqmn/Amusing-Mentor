import { redirect } from 'next/navigation';
import { adminDb, userDb } from './db';

export type AdminUser = {
  id: string;
  role: 'admin' | 'owner' | 'moderator';
  display_name: string | null;
};

/**
 * Every admin page and every mutation calls this first.
 * Identity comes from the user's own session, never from a request parameter.
 */
export async function requireAdmin(
  minimum: 'moderator' | 'admin' = 'admin',
): Promise<AdminUser> {
  const supabase = await userDb();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/admin');

  const { data: profile } = await adminDb()
    .from('profiles')
    .select('id, role, display_name, status')
    .eq('id', user.id)
    .single();

  if (!profile || profile.status !== 'active') redirect('/');

  const rank = { moderator: 1, admin: 2, owner: 3 } as Record<string, number>;
  if ((rank[profile.role] ?? 0) < rank[minimum]) redirect('/');

  return profile as AdminUser;
}
