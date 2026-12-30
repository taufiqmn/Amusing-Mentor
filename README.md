# Amusing Mentor

A tutoring marketplace for East West University and BRAC University students. Students find senior students who passed a course and join a free trial. Tutors are verified by grade sheet. Payments are held by the platform and released class by class.

## Stack

- Frontend: plain HTML, CSS and JavaScript, no build step (`src/`)
- Backend: Supabase (Postgres, Google sign-in, Storage, row-level security, SQL functions)
- Hosting: Vercel (static files)

## Folder layout

```
src/                 the live site (this is what Vercel serves)
  index.html         page shell
  app.js             the whole app: routes, screens, Supabase calls
  style.css          styles
  privacy.html       privacy policy
  terms.html         terms of service
  vercel.json        security headers, clean URLs, Content-Security-Policy
docs/
  UPDATE-DIAGNOSIS.md   why the 2 Dec 2026 update zip was not merged
archive/
  update-2026-12-02/    the uploaded update, untouched, NOT deployed
```

`src/` is the Vercel root directory (Project Settings, General, Root Directory = `src`). There is no build command and no framework.

## Supabase

- The project URL and the publishable key are at the top of `src/app.js`. The publishable key is meant to be public; access is controlled by row-level security in the database.
- Never put the service-role key or any secret in this repository.
- Private storage buckets: `evidence` (grade sheets, deleted after review) and `ticket-evidence` (help desk files).
- Google sign-in is set up in Supabase, Authentication, Providers.

### Save the database into this repository

The database setup (tables, policies, functions) is not in these files yet. Export it once with the Supabase CLI so it is versioned:

```
npm install -g supabase
supabase login
supabase link --project-ref yscsshzgbrzllklzlzbm
supabase db pull
```

That creates `supabase/migrations/...sql` from the live database. Commit that folder. From then on, make every database change as a migration file instead of editing the dashboard directly.

## Deploying

Connect this repository to the Vercel project (Project Settings, Git) so each push to `main` deploys. Keep Root Directory set to `src`.

## Rules built into the database

- Only courses with a verified grade of A- or better can be offered (setting `min_grade_to_tutor`).
- Chat, bios, descriptions, reviews and requests reject phone numbers, emails, outside links and off-platform payment requests.
- Payments: submitted, verified and held. Courses with a class count then pay the tutor class by class.
- Quizzes: correct answers are never sent to students; they appear after the quiz closes.

## Update of 30 December 2026

Interactive 3D glass objects, study timer, progress, scores and badges, activity records for students and tutors, a course library for each campus, and a quick helper with fixed answers.

## Update of 28 December 2026

Separate EWU and BRACU campuses, bottom bar, community answers, matched feed, tutor offers, single-topic courses, trials counted in classes, payment in two halves, class page with attendance and feedback, class-by-class tutor pay, withdrawals, refunds, ratings by course, strikes and bans. **Read `docs/INSTALL.md` before deploying.**

## Not built yet

Automatic recording and email notifications (both need an outside service), and limiting a staff member to one university.
