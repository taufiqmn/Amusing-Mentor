# Diagnosis of `amusing-mentor-update.zip` (2 Dec 2026)

Checked against the live site (static HTML/JS on Vercel) and the live Supabase project `yscsshzgbrzllklzlzbm`.

## Verdict

**Do not merge or apply this update as it is.** It was written for a different app: a Next.js / TypeScript project with its own `am` database schema. Your live site is a plain static app that uses the `public` schema. Nothing in the update connects to what is live, and applying its migrations to the live database fails and, if forced, creates security holes.

The update is kept unchanged in `archive/update-2026-12-02/` for reference. It is not deployed and not part of the live site.

## What the update contains

| Part | What it is | Works with the live site? |
|---|---|---|
| `supabase/migrations/20261202090000` to `090800` | A new `am` schema: its own profiles, universities, courses, enrollments, sessions, payments, wallets, ledger, cash-outs, refunds, 122 settings, cron jobs | No. A parallel money system. The live site uses `public.payments`, `public.enrollments` and so on. |
| `20261202100000_activity_stats.sql`, `20261202100100_stats_views.sql` | Activity log, study-time totals, attendance (`session_attendance`), assessments, profile statistics | Partly useful ideas, but they fail or are unsafe as written (below). |
| `app/`, `components/`, `lib/` (TSX/TS) | Next.js admin panel, profile page, dark/light theme, activity components | No. The live site has no Next.js, no `package.json`, no build. The zip has no `package.json`, `tsconfig` or layout either, so it cannot run on its own. |
| `previews/`, `tests/`, docs | HTML mock-ups, a test harness, shipping notes | Reference only. |

## Problems found (verified)

### Migrations fail on the live database

1. **`pg_trgm` is not installed** (live extensions: only `pgcrypto`). `gin_trgm_ops` indexes in `090200_domain.sql` and `100000_activity_stats.sql` fail with `operator class "gin_trgm_ops" does not exist` (tested). The migration run stops at the third file.
2. **Role `owner` does not exist.** `public.is_staff()` tests `role in ('admin','owner')`, but the live `app_role` enum is `admin, staff, student, tutor`. Creating the function fails with `invalid input value for enum app_role: "owner"` (tested). It would also ignore your `staff` role.
3. **`courses.is_active` does not exist.** `100100_stats_views.sql` creates a policy `courses_read using (is_active)`. The live `courses` table has no such column, and a policy named `courses_read` already exists live (it would be dropped and replaced).
4. **`public.universities` and `public.courses`:** the update's `create table if not exists` is skipped (tables exist), so anything relying on its extra columns (`slug`, `accent`) fails.

### Security holes (would be created if the failures were "fixed" by forcing it through)

5. **`record_heartbeat(session, user, seconds)`** is `security definer`, granted to every logged-in user, and takes the user id and the seconds as arguments. Anyone could credit unlimited attendance minutes to any user on any session. That makes attendance useless as complaint evidence.
6. **`profile_stats(user)` and `user_activity(user, ...)`** are `security definer` and take any user id, so any logged-in user could read any other user's study activity and marks.
7. **`log_activity(...)` and similar helpers** are `security definer` with no `revoke ... from public, anon`. Postgres gives `execute` to everyone by default, so logged-out visitors could write fake activity rows.
8. **About 30 `security definer` functions in `am` (for example `verify_payment`, `approve_cashout`, `set_setting`) have no permission check inside and no `revoke`.** The update's README tells you to add `am` to Supabase's exposed schemas. Once exposed, anyone could call them through the API: confirm payments, mark cash-outs paid, change settings.

### Design mismatches

9. The admin panel reads `am.profiles` (roles `admin`, `owner`, `moderator`), which nothing fills from real sign-ups. Your admin account would not be recognised, so the panel would redirect everyone away, and its queues read `am.*` tables the live site never writes.
10. The update's `assessments` / `assessment_results` duplicate the live quizzes (`quizzes`, `quiz_attempts`). The profile "Marks" tab would stay empty.
11. `MERGE.md` itself says the base repo was never seen. It was written from a diagram, not from your code.

## What is worth keeping (re-built safely, not copied)

- Attendance and who-joined records (needs the fixes in items 5 to 7: server-side time, membership check, user taken from the login, no caller-supplied minutes).
- Study streak, heat-map and profile statistics (read only the caller's own data, or only public events).
- Dark/light theme and the profile page layout (port to the static site).
- The money ledger idea (wallet and cash-out records) if you later want a record of what you owe each tutor. It should be built on the live `public.payments`, not as a second system.

## Decision needed

Keep the current static site and add these features one at a time to the live database (recommended; small, tested steps), or commit to rewriting the site in Next.js, which means redoing every screen and is a much larger project.
