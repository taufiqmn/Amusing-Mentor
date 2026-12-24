# Amusing Mentor — update package

Built against **your actual schema**, read from the Supabase diagram you sent:
`profiles · tutor_profiles · offerings · enrollments · reviews · questions ·
class_sessions · schedule_rules`.

Everything here is **additive**. No migration renames, drops or alters a column
you already have.

---

## Read this first

**This is not a copy of your repo.** I have no access to your GitHub, so I
cannot ship files that "match the originals" — I have never seen your
`app/`, your components or your existing pages. What this *is*: every new file,
complete and ready to drop in, plus a merge guide that says exactly where each
one goes. Connect GitHub to the Claude account that has it, and I can open a
real pull request against your actual files instead.

---

## What's new in this update

### 1. Day/night mode
`styles/tokens.css` carries the whole design system including a dark theme.
Only tokens change between modes — no component needs a dark variant.

- `app/providers/ThemeProvider.tsx` — state, persistence, follows the OS until the user chooses
- `app/components/ThemeToggle.tsx` — the sun/moon button
- `themeScript` — an inline snippet for `<head>` that sets the mode **before first paint**, so there is no white flash

### 2. Activity, study time and marks
The thing you asked for: how many students a mentor has, how long each student
studied, what they scored, and a full activity timeline — all on their own tabs.

| Table | What it holds |
|---|---|
| `session_attendance` | who was in each class and for how long, with a verified flag |
| `study_time_daily` | per-user per-day rollup, so a profile page is one indexed read |
| `assessments` | a quiz or test attached to an offering |
| `assessment_results` | marks, with per-concept breakdown |
| `activity_events` | append-only timeline behind the Activity tab |
| `universities`, `courses` | something for your loose `university_id` / `course_id` columns to point at |

Study time is **not a timer**. `record_heartbeat()` is pinged every 15 seconds
only while the tab is focused and the user has moved recently; a class counts as
attended at 60% of scheduled time (configurable). An idle tab left open
overnight earns nothing.

Activity events write themselves — triggers on `enrollments`, `reviews`,
`questions`, `session_attendance` and `assessment_results` mean you never have
to remember to log anything.

### 3. Views the profile page reads

```sql
select * from v_student_stats where user_id = $1;   -- hours, attendance, marks, streak
select * from v_tutor_stats   where user_id = $1;   -- students, classes, rating, response time
select public.profile_stats($1);                    -- both, as one JSON blob
select * from public.user_activity($1, null, 40, null);
select * from public.study_chart($1, 12);
select * from public.study_heatmap($1);
select * from public.weak_concepts($1, 5);
```

### 4. Money layer (from the previous patch, included here)
Wallet, double-entry ledger, class-count trials, bKash verification, cash-outs,
refunds, the admin panel and 122 admin-changeable settings. Lives in its own
`am` schema so it cannot collide with your `public` tables.

---

## Test results

Run on PostgreSQL 16.15, applied to a clean database **on top of your schema**,
in migration order:

```
all 11 migrations                 ok
money layer         87 passed, 0 failed
activity layer      56 passed, 0 failed
ledger invariants   all 6 hold
```

The activity suite covers heartbeat accumulation, the verified threshold, daily
rollups, streaks, concept mastery ordering, all nine auto-log triggers, and every
field of both stats views.

---

## What's in here

```
supabase/migrations/     11 files — apply in filename order
  ...090000 → 090800     money, wallet, admin, settings   (am schema)
  ...100000              activity, study time, marks      (public schema)
  ...100100              stats views, RPCs, RLS           (public schema)

app/
  admin/                 the full admin panel
  profile/[id]/          profile page with Overview · Activity · Study time · Marks · Courses
  providers/             ThemeProvider
  components/            ThemeToggle
  api/cron/              scheduled jobs when pg_cron is not used

lib/
  activity.ts            typed wrappers for every new RPC
  heartbeat.ts           the client-side study-time tracker

styles/tokens.css        design system, light + dark
previews/                the five HTML previews
tests/                   schema stub, harness, three suites
docs/                    shipping guide, money-layer apply guide
```

---

## Apply it

1. `git checkout -b feat/activity-and-dark-mode`
2. Copy `supabase/migrations/*.sql` into your repo, then `supabase db push`
3. **Supabase → Settings → API → Exposed schemas → add `am`** (the money layer needs it; the activity layer is in `public` and needs nothing)
4. Copy `app/`, `lib/` and `styles/` per **MERGE.md**
5. `npx tsc --noEmit && npm run build`

Full detail in **MERGE.md**.

---

## Two things to decide

**Your trials are day-based** (`offerings.trial_days`, `enrollments.trial_extended_days`).
The money layer counts trials in **classes** instead, which is what you asked for
earlier. Both can coexist — migration 006 keeps class-count trials inside `am`,
and your `trial_days` column is untouched. Decide which one the UI reads from
before you ship, or you will have two trials running at once.

**Sessions hang off offerings, not enrolments.** That is the better shape for
group classes and I have not changed it — `session_attendance` resolves the
enrolment per user per session instead. Worth knowing if you compare this with
the earlier money-layer design, which assumed per-enrolment sessions.
