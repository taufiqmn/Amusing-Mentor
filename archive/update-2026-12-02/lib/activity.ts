import { createClient } from '@supabase/supabase-js';

/** Shapes returned by the SQL in supabase/migrations/20261202100*.sql */

export type StudentStats = {
  user_id: string; display_name: string | null;
  minutes_studied: number; hours_studied: number; minutes_this_week: number;
  avg_minutes_per_active_day: number; streak_days: number; active_days: number;
  classes_attended: number; classes_partial: number; attendance_rate: number | null;
  courses_enrolled: number; courses_active: number; courses_completed: number;
  mentors_worked_with: number;
  quizzes_taken: number; avg_mark: number | null; best_mark: number | null;
  avg_mark_30d: number | null; quizzes_passed: number;
  questions_asked: number; reviews_left: number; joined_at: string;
};

export type TutorStats = {
  user_id: string; display_name: string | null; bio: string | null; is_active: boolean;
  students_total: number; students_active: number; students_returning: number;
  classes_taught: number; hours_taught: number; offerings_live: number;
  rating: number | null; rating_count: number; reviews_total: number;
  courses_completed: number; completion_rate: number | null;
  questions_answered: number; avg_response_hours: number | null;
  streak_days: number; joined_at: string;
};

export type ProfileStats = {
  role: string;
  student: StudentStats | null;
  tutor: TutorStats | null;
};

export type ActivityEvent = {
  id: number; kind: string; title: string; detail: string | null;
  value_num: number | null; course_code: string | null; offering_id: string | null;
  actor_name: string | null; actor_id: string | null; at: string;
};

export type StudyWeek = { week_start: string; minutes: number; sessions: number };
export type HeatDay   = { day: string; minutes: number };
export type WeakConcept = { concept: string; mastery: number; attempts: number };

function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

export async function getProfileStats(userId: string): Promise<ProfileStats | null> {
  const { data, error } = await db().rpc('profile_stats', { p_user: userId });
  if (error) throw error;
  return data as ProfileStats | null;
}

export async function getActivity(
  userId: string,
  opts: { kinds?: string[]; limit?: number; before?: string } = {},
): Promise<ActivityEvent[]> {
  const { data, error } = await db().rpc('user_activity', {
    p_user: userId,
    p_kinds: opts.kinds ?? null,
    p_limit: opts.limit ?? 40,
    p_before: opts.before ?? null,
  });
  if (error) throw error;
  return (data ?? []) as ActivityEvent[];
}

export async function getStudyChart(userId: string, weeks = 12): Promise<StudyWeek[]> {
  const { data, error } = await db().rpc('study_chart', { p_user: userId, p_weeks: weeks });
  if (error) throw error;
  return (data ?? []) as StudyWeek[];
}

export async function getHeatmap(userId: string): Promise<HeatDay[]> {
  const { data, error } = await db().rpc('study_heatmap', { p_user: userId });
  if (error) throw error;
  return (data ?? []) as HeatDay[];
}

export async function getWeakConcepts(userId: string, limit = 5): Promise<WeakConcept[]> {
  const { data, error } = await db().rpc('weak_concepts', { p_user: userId, p_limit: limit });
  if (error) throw error;
  return (data ?? []) as WeakConcept[];
}

/** Group a flat activity list into day buckets for the timeline UI. */
export function groupByDay(events: ActivityEvent[]) {
  const out: { label: string; items: ActivityEvent[] }[] = [];
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 864e5).toDateString();

  for (const e of events) {
    const d = new Date(e.at).toDateString();
    const label = d === today ? 'Today' : d === yesterday ? 'Yesterday'
      : new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(e);
    else out.push({ label, items: [e] });
  }
  return out;
}
