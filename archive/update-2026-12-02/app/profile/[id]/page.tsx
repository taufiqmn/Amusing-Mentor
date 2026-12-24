import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import {
  getProfileStats, getActivity, getStudyChart, getHeatmap, getWeakConcepts,
} from '@/lib/activity';
import { ProfileTabs } from './ProfileTabs';

export const dynamic = 'force-dynamic';

export default async function ProfilePage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );

  const { data: profile } = await db
    .from('profiles')
    .select('id, full_name, avatar_url, role, university_id, created_at')
    .eq('id', id)
    .single();

  if (!profile) notFound();

  // one round trip each, all read-only
  const [stats, activity, chart, heat, weak] = await Promise.all([
    getProfileStats(id),
    getActivity(id, { limit: 60 }),
    getStudyChart(id, 12),
    getHeatmap(id),
    getWeakConcepts(id, 6),
  ]);

  return (
    <ProfileTabs
      profile={profile}
      stats={stats}
      activity={activity}
      chart={chart}
      heat={heat}
      weak={weak}
    />
  );
}
