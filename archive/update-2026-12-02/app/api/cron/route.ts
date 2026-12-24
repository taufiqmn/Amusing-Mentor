import { NextResponse } from 'next/server';
import { adminDb } from '@/app/admin/_lib/db';

export const dynamic = 'force-dynamic';

/**
 * Runs the scheduled jobs when pg_cron is not available.
 * Add to vercel.json:
 *   { "crons": [{ "path": "/api/cron", "schedule": "*\/15 * * * *" }] }
 * Vercel sends the CRON_SECRET as a bearer token.
 */
export async function GET(request: Request) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }

  const { data, error } = await adminDb().rpc('run_scheduled_jobs');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // If any ledger invariant is false, something is seriously wrong — surface it loudly.
  const broken = (data?.invariants ?? []).filter((i: { ok: boolean }) => !i.ok);
  if (broken.length) {
    console.error('LEDGER INVARIANT VIOLATED', broken);
    return NextResponse.json({ ...data, alert: 'ledger invariant violated' }, { status: 500 });
  }
  return NextResponse.json(data);
}
