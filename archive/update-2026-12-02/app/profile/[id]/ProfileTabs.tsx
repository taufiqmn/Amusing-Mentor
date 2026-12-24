'use client';

import { useMemo, useState } from 'react';
import {
  groupByDay,
  type ActivityEvent, type HeatDay, type ProfileStats, type StudyWeek, type WeakConcept,
} from '@/lib/activity';

type Profile = {
  id: string; full_name: string | null; avatar_url: string | null;
  role: string; university_id: string | null; created_at: string;
};

type Tab = 'overview' | 'activity' | 'time' | 'marks' | 'courses';

const TABS: { k: Tab; label: string }[] = [
  { k: 'overview', label: 'Overview' },
  { k: 'activity', label: 'Activity' },
  { k: 'time',     label: 'Study time' },
  { k: 'marks',    label: 'Marks' },
  { k: 'courses',  label: 'Courses' },
];

export function ProfileTabs({
  profile, stats, activity, chart, heat, weak,
}: {
  profile: Profile; stats: ProfileStats | null; activity: ActivityEvent[];
  chart: StudyWeek[]; heat: HeatDay[]; weak: WeakConcept[];
}) {
  const isTutor = Boolean(stats?.tutor);
  const [as, setAs] = useState<'student' | 'tutor'>(isTutor ? 'tutor' : 'student');
  const [tab, setTab] = useState<Tab>('overview');

  const s = stats?.student ?? null;
  const t = stats?.tutor ?? null;

  const cards = as === 'tutor' && t
    ? [
        { k: 'Students taught',   v: t.students_total,  s: `${t.students_active} active right now` },
        { k: 'Classes taught',    v: t.classes_taught,  s: `${t.hours_taught} hours total` },
        { k: 'Rating',            v: t.rating ?? '—',   s: `from ${t.reviews_total} reviews` },
        { k: 'Returning students',v: t.students_returning,
          s: t.students_total ? `${Math.round(t.students_returning / t.students_total * 100)}% came back` : '—' },
      ]
    : [
        { k: 'Hours studied',   v: s?.hours_studied ?? 0,
          s: `${Math.round((s?.minutes_this_week ?? 0) / 6) / 10}h this week` },
        { k: 'Classes attended',v: s?.classes_attended ?? 0,
          s: `${s?.attendance_rate ?? 0}% attendance rate` },
        { k: 'Average mark',    v: s?.avg_mark != null ? `${s.avg_mark}%` : '—',
          s: s?.avg_mark_30d != null ? `${s.avg_mark_30d}% in the last 30 days` : 'no quizzes yet' },
        { k: 'Study streak',    v: s?.streak_days ?? 0, s: `days · ${s?.active_days ?? 0} active days` },
      ];

  return (
    <div className="wrap">
      <div className="pcover" />

      <div className="phead">
        <Avatar name={profile.full_name ?? 'User'} size={72} className="pav" />
        <div className="grow">
          <div className="row gap3" style={{ flexWrap: 'wrap' }}>
            <h1 className="pname">{profile.full_name}</h1>
            <span className="tag tag-good">{isTutor ? 'Mentor' : 'Student'}</span>
          </div>
          <div className="pmeta">
            <span>{profile.role}</span><span>·</span>
            <span>Joined {new Date(profile.created_at).toLocaleDateString('en-GB',
              { month: 'short', year: 'numeric' })}</span>
          </div>
        </div>
        {isTutor && (
          <div className="viewas" style={{ marginLeft: 'auto' }}>
            <button className={as === 'student' ? 'on' : ''} onClick={() => setAs('student')}>As student</button>
            <button className={as === 'tutor' ? 'on' : ''} onClick={() => setAs('tutor')}>As mentor</button>
          </div>
        )}
      </div>

      <div className="statgrid">
        {cards.map((c) => (
          <div className="sbox" key={c.k}>
            <div className="k">{c.k}</div>
            <div className="v">{String(c.v)}</div>
            <div className="s">{c.s}</div>
          </div>
        ))}
      </div>

      <div className="tabs" style={{ marginTop: 'var(--s6)' }}>
        {TABS.map((x) => (
          <button key={x.k} className={`tab ${tab === x.k ? 'on' : ''}`} onClick={() => setTab(x.k)}>
            {x.label}
          </button>
        ))}
      </div>

      <div style={{ padding: 'var(--s5) 0 var(--s16)' }}>
        {tab === 'overview' && <Overview s={s} t={t} as={as} weak={weak} />}
        {tab === 'activity' && <Activity events={activity} />}
        {tab === 'time'     && <StudyTime chart={chart} heat={heat} />}
        {tab === 'marks'    && <Marks weak={weak} />}
        {tab === 'courses'  && <Courses />}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- pieces */

function Overview({ s, t, as, weak }: {
  s: ProfileStats['student']; t: ProfileStats['tutor'];
  as: 'student' | 'tutor'; weak: WeakConcept[];
}) {
  const rows: [string, string | number][] = as === 'tutor' && t
    ? [['Live offerings', t.offerings_live], ['Courses completed', t.courses_completed],
       ['Completion rate', t.completion_rate != null ? `${t.completion_rate}%` : '—'],
       ['Questions answered', t.questions_answered],
       ['Avg response time', t.avg_response_hours != null ? `${t.avg_response_hours}h` : '—'],
       ['Hours taught', t.hours_taught]]
    : s
    ? [['Courses enrolled', s.courses_enrolled], ['Courses completed', s.courses_completed],
       ['Mentors worked with', s.mentors_worked_with], ['Quizzes taken', s.quizzes_taken],
       ['Quizzes passed', s.quizzes_passed], ['Questions asked', s.questions_asked],
       ['Reviews left', s.reviews_left],
       ['Best mark', s.best_mark != null ? `${s.best_mark}%` : '—']]
    : [];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 'var(--s4)' }}>
      <div className="card">
        <div className="card-head"><span className="card-title">At a glance</span></div>
        <div className="card-pad" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--s3) var(--s5)' }}>
          {rows.map(([k, v]) => (
            <div className="between" key={k} style={{ padding: '5px 0', borderBottom: '1px solid var(--n100)' }}>
              <span style={{ fontSize: 'var(--t-sm)', color: 'var(--n600)' }}>{k}</span>
              <b style={{ fontSize: 'var(--t-sm)' }}>{v}</b>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><span className="card-title">Concept mastery</span>
          <span className="hint">weakest first</span></div>
        <div className="card-pad">
          {weak.length === 0 && <p className="hint">No quiz results yet.</p>}
          {weak.map((w) => {
            const pct = Math.round(w.mastery * 100);
            const c = pct < 50 ? 'var(--bad)' : pct < 75 ? 'var(--warn)' : 'var(--good)';
            return (
              <div className="mast" key={w.concept}>
                <span className="nm">{w.concept}</span>
                <span className="track"><span className="fill" style={{ width: `${pct}%`, background: c }} /></span>
                <span className="pc" style={{ color: c }}>{pct}%</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Activity({ events }: { events: ActivityEvent[] }) {
  const [kind, setKind] = useState<string | null>(null);
  const filtered = useMemo(
    () => (kind ? events.filter((e) => e.kind.startsWith(kind)) : events),
    [events, kind]);
  const days = useMemo(() => groupByDay(filtered), [filtered]);

  const filters: [string, string | null][] = [
    ['All', null], ['Classes', 'class'], ['Quizzes', 'quiz'],
    ['Questions', 'question'], ['Money', 'pay'],
  ];

  return (
    <>
      <div className="row gap2" style={{ marginBottom: 'var(--s4)', flexWrap: 'wrap' }}>
        {filters.map(([label, k]) => (
          <button key={label} className={`chip ${kind === k ? 'chip-on' : ''}`}
                  onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>
      <div className="card card-pad">
        {days.length === 0 && <p className="hint">Nothing here yet.</p>}
        {days.map((d) => (
          <div key={d.label}>
            <div className="tlday">{d.label}</div>
            <div className="tl">
              {d.items.map((e) => (
                <div className="tlitem" key={e.id}>
                  <span className={`tldot ${toneFor(e.kind)}`} />
                  <div className="tltitle">{e.title}</div>
                  {e.detail && <div className="tldetail">{e.detail}</div>}
                  <div className="tltime">
                    {new Date(e.at).toLocaleString('en-GB',
                      { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })}
                    {e.course_code ? ` · ${e.course_code}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

const toneFor = (kind: string) =>
  kind.includes('passed') || kind.includes('completed') || kind.includes('received') ? 'good'
  : kind.includes('class') || kind.includes('trial') || kind.includes('enrolled') ? 'brand'
  : kind.includes('missed') ? 'warn' : '';

function StudyTime({ chart, heat }: { chart: StudyWeek[]; heat: HeatDay[] }) {
  const max = Math.max(1, ...chart.map((c) => c.minutes));
  const total = heat.reduce((a, b) => a + b.minutes, 0);
  const level = (m: number) => (m === 0 ? '' : m < 30 ? 'l1' : m < 55 ? 'l2' : m < 80 ? 'l3' : 'l4');

  return (
    <>
      <div className="card">
        <div className="card-head">
          <span className="card-title">Study activity, last 12 months</span>
          <span className="hint">{Math.round(total / 60)} hours over {heat.filter(h => h.minutes > 0).length} active days</span>
        </div>
        <div className="card-pad">
          <div className="heat">
            {heat.map((h) => (
              <i key={h.day} className={level(h.minutes)}
                 title={`${new Date(h.day).toDateString()} — ${h.minutes} min`} />
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 'var(--s4)' }}>
        <div className="card-head"><span className="card-title">Minutes per week</span></div>
        <div className="card-pad">
          <div className="bars">
            {chart.map((w) => (
              <div className="bar" key={w.week_start}>
                <b style={{ height: `${Math.max((w.minutes / max) * 100, 3)}%` }} />
                <span>{new Date(w.week_start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function Marks({ weak }: { weak: WeakConcept[] }) {
  return (
    <div className="card">
      <div className="card-head"><span className="card-title">What to work on next</span></div>
      <div className="card-pad">
        {weak.length === 0 && <p className="hint">No quiz results yet.</p>}
        {weak.map((w, i) => (
          <div className="between" key={w.concept}
               style={{ padding: 'var(--s3) 0', borderBottom: '1px solid var(--n100)' }}>
            <div className="row gap3">
              <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--bad-bg)',
                color: 'var(--bad)', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 800 }}>
                {i + 1}</span>
              <div>
                <div style={{ fontSize: 'var(--t-sm)', fontWeight: 650 }}>{w.concept}</div>
                <div className="hint">{Math.round(w.mastery * 100)}% mastery across {w.attempts} attempts</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Courses() {
  return (
    <div className="card card-pad">
      <p className="hint">
        Wire this to your <code>enrollments</code> / <code>offerings</code> query —
        the preview in <code>previews/profile.html</code> shows the intended layout.
      </p>
    </div>
  );
}

function Avatar({ name, size, className = '' }: { name: string; size: number; className?: string }) {
  const pairs = [['#6366f1','#8b5cf6'],['#0ea5e9','#2563eb'],['#f59e0b','#ef4444'],
    ['#10b981','#059669'],['#ec4899','#be185d'],['#14b8a6','#0891b2']];
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b] = pairs[h % pairs.length];
  const ini = name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <div className={`av ${className}`}
         style={{ width: size, height: size, fontSize: size * 0.35,
                  background: `linear-gradient(135deg,${a},${b})` }}>
      {ini}
    </div>
  );
}
