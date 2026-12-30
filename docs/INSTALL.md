# Installing the update

Do the database first, then the website. The new website does not work without the new database parts.

## 1. Supabase (about 5 minutes)

1. Back up first. Supabase > Database > Backups. If your plan has no backups, export your tables from the Table Editor.
2. SQL Editor > New query. Paste all of `supabase/migrations/20261228090000_class_money_community.sql`. Press Run.
3. You should see one row that starts with **INSTALLED**. Do step 2 straight away: until the new website is up, parts of the old one will not work.
   - `course_card_unique_rules` should say `none`. If it shows anything else, copy it to Claude.
   - `library_file_uploads` should say `on`. If it says `OFF`, everything still works, but people can share only written notes. Send Claude the result to fix it.
   - `campus_emails` shows which campus still has no email domain.
4. **An error, or a line starting "STOPPED"**, means nothing was changed. Do not upload the website. Copy the error and send it to Claude, with the result of `supabase/live-check.sql`.

## 2. GitHub

1. Copy everything in this folder over your repository and commit it.
2. If Vercel is connected to GitHub, it deploys by itself. Keep Root Directory set to `src`.
3. If something looks wrong, open Vercel > Deployments and roll back to the last version. Then run `supabase/undo.sql` in the SQL Editor. It switches the new rules off and deletes nothing.

## 3. Settings to finish

1. Site > Admin > Universities and courses: enter each university's student email domain. **While a domain is empty, any Google account can join that campus.** EWU's published format is `std.ewubd.edu`. Confirm BRACU's with a student.
2. Enter your bKash number on the same page.
3. Turn on two-step login for every admin and staff Google account, and for GitHub, Vercel and Supabase.

## 4. Test before real students pay

Use two test accounts and small amounts.

- [ ] A tutor publishes a full course and a single topic
- [ ] A student joins, and the free trial ends after the right class
- [ ] The student pays the first half, and staff confirm it
- [ ] Both people press Join class and the call opens
- [ ] The tutor marks the class delivered
- [ ] The student reports a problem, and an admin decides 50%
- [ ] The student gets the refund choice
- [ ] The tutor adds a bKash number, waits 24 hours and withdraws
- [ ] A student shares a note and a PDF. Staff approve the PDF in Admin > Library, and a second student can open it
- [ ] The study timer runs for two minutes and shows in My records
- [ ] The 3D objects move well on a real cheap Android phone and an iPhone
- [ ] Chat, quizzes and the help desk still work as before

## Money settings

Supabase, table `money_settings` (one row). Changes to the commission or reserve apply to new courses only.

| Setting | Now | Meaning |
|---|---|---|
| `fee_percent` | your current fee, or 10 | Commission. Change `platform_fee_percent` too, because the site shows that number |
| `reserve_percent` | 20 | Part of the tutor's share kept back |
| `clear_hours` | 24 | Time students have to report a class |
| `reserve_days` | 7 | Wait after the last class clears |
| `min_withdraw` | 500 | Smallest withdrawal in BDT |
| `two_person_payout` | off | Turn on once you have two admins |
| `credit_enabled` | off | Keep off until a lawyer approves course credit |

## What was tested, and what was not

Tested on a copy of the 8 tables in your diagram of 27 December 2026, plus the other tables rebuilt from the columns `app.js` uses: money rules, access rules and every screen. Not tested: your real security rules and existing functions, which a diagram does not show, Google sign-in, real video calls and real bKash payments. That is why step 4 matters.

- `scene/` holds the 3D source. `src/scene.js` is the built file the site uses. Rebuild only after editing: `cd scene && npm install && npm run build`
- Helper answers live in the `FAQ` list in `src/app.js`
- `tests/run.sh`: database rules on a throwaway local Postgres
- `python3 tests/screens.py OUT_FOLDER`: every screen as guest, student, tutor and admin
