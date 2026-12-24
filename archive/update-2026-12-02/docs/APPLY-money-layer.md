# Applying this patch

Nine SQL migrations, one admin panel, two test suites. The SQL is namespaced to a
new `am` schema, so it adds to your database rather than altering anything you
already have.

---

## 1. Before you start

```bash
git checkout -b feat/wallet-and-admin
```

Take a database backup. Supabase → Database → Backups.

**Dependencies** (you probably have the first two already):

```bash
npm i @supabase/supabase-js @supabase/ssr
```

**Environment variables** — add `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` to
Vercel. The service-role key must never appear in a `NEXT_PUBLIC_*` variable and
must never be imported into a client component. `app/admin/_lib/db.ts` is the
only file that reads it.

---

## 2. Apply the migrations

Copy `supabase/migrations/*.sql` into your repo's `supabase/migrations/`, then:

```bash
supabase db push
```

Or paste each file, in filename order, into the Supabase SQL editor. Order matters.

**Then expose the schema to the API.** Supabase → Settings → API → *Exposed
schemas* → add `am`. Without this every `.rpc()` call returns "schema must be one
of the following". This is the single most common thing to miss.

**Optional:** Database → Extensions → enable `pg_cron`, then re-run migration 009.
Without pg_cron, use the Vercel cron route instead (step 5).

---

## 3. Seed your spaces

```sql
insert into am.universities (slug, name, email_domains, theme) values
  ('bracu','BRAC University','{g.bracu.ac.bd,bracu.ac.bd}','{"accent":"#1d4ed8"}'),
  ('ewu','East West University','{ewubd.edu}','{"accent":"#047857"}');
```

Verify those email domains against what the universities actually issue before
you rely on them for space membership.

Make yourself an admin:

```sql
update am.profiles set role = 'owner' where id = '<your auth.users id>';
```

If you have no `am.profiles` row yet, insert one keyed to your `auth.users` id.

---

## 4. Install the admin panel

Copy `app/admin/` and `app/api/cron/` into your Next.js `app/` directory.

It expects Tailwind. If you don't use Tailwind, the pages still work — they'll
just be unstyled. Check the import alias in `app/api/cron/route.ts` matches your
`tsconfig.json` paths (`@/*`).

Then:

```bash
npx tsc --noEmit
npm run build
```

Visit `/admin`.

---

## 5. Scheduled jobs

If you enabled pg_cron, nothing more to do. Otherwise add to `vercel.json`:

```json
{ "crons": [{ "path": "/api/cron", "schedule": "*/15 * * * *" }] }
```

These jobs release earnings whose dispute window has closed, revoke provisional
access that was never reconciled, expire stale invoices, and check the ledger
invariants nightly. **If an invariant ever comes back false, stop taking payments
and investigate** — it means money has gone somewhere unaccounted for.

---

## 6. Connect your existing tables

Every new table carries an `external_ref` column. Two ways to adopt:

**Option A — `am` becomes canonical for money.** Your existing enrolment rows
keep serving the student-facing UI; create a matching `am.enrolments` row for
anything that involves payment, and store your old id in `external_ref`. This is
the lower-risk path and what I'd do.

**Option B — migrate fully.** Backfill `am.*` from your current tables, point the
app at the new ones, and retire the old. More work, cleaner end state.

Either way, do not write to `am.ledger_entries` directly. Every money movement
goes through `am.post_txn()` or one of the functions that calls it. The table has
a trigger that refuses direct updates and deletes.

---

## 7. Set your numbers

Go to `/admin/settings` and set, at minimum:

| Setting | Why |
|---|---|
| `payment.bkash_receiver_number` | Students need to know where to send money |
| `payment.daily_receive_cap` | Your real bKash limit. The dashboard warns as you approach it |
| `payout.release_mode` | `on_completion`, `fractional`, or `hybrid` — see below |
| `trial.classes_default` | Starts at 2 |
| `pricing.fee_tier_*` | Your commission by mentor tier |

### Choosing a release mode

- **`on_completion`** — mentor earns per class, but nothing becomes withdrawable
  until the course is marked complete. Maximum protection for the student,
  hardest on mentor cash flow.
- **`fractional`** — each class's share becomes withdrawable as soon as its
  dispute window closes. Best for mentor supply.
- **`hybrid`** *(default)* — releases `payout.fractional_release_percent`
  (default 70%) per class and holds the rest until completion. This is the
  balance I'd ship with: mentors see money every week, and you keep a
  meaningful holdback against disputes.

`payout.cashout_requires_course_complete` is a separate, stricter gate: with it
on, even released money can only be withdrawn once that course is finished.

---

## 8. Run the tests

```bash
# against a local Postgres (not your production database)
psql "$DATABASE_URL" -f tests/00_stub.sql       # local only, never on Supabase
psql "$DATABASE_URL" -f tests/01_harness.sql
psql "$DATABASE_URL" -f tests/02_tests.sql

node tests/03_rpc_contract.js
```

The SQL suite truncates every `am` table. **Only ever point it at a scratch
database.**
