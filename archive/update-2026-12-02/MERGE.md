# Merge guide

Where each file goes, and what to change in files I cannot see.

---

## 1. Migrations — safe to copy as-is

```bash
cp -r supabase/migrations/* <your-repo>/supabase/migrations/
supabase db push
```

They are timestamped, so they sort after anything you already have. Apply them
in filename order; `supabase db push` does this for you.

**If you already created `public.courses` or `public.universities`**, migration
010 uses `create table if not exists` and will leave yours alone — but check
that your columns include what `v_student_stats` reads (`courses.code`).

---

## 2. Styles

Copy `styles/tokens.css` into your repo and import it **once**, before your own
CSS, in `app/layout.tsx`:

```tsx
import './globals.css';
import '@/styles/tokens.css';
```

If you use Tailwind, keep it — the tokens are plain CSS variables and do not
fight it. Point your Tailwind theme at them so both systems agree:

```js
// tailwind.config.ts
theme: { extend: { colors: {
  brand: 'var(--brand)', surface: 'var(--n0)', ink: 'var(--n900)',
}}}
```

---

## 3. Dark mode — three edits to your root layout

```tsx
// app/layout.tsx
import { ThemeProvider, themeScript } from '@/app/providers/ThemeProvider';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="bracu" suppressHydrationWarning>
      <head>
        {/* 1. sets the mode before first paint — prevents the white flash */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {/* 2. wrap the tree */}
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
```

```tsx
// 3. put the button in your header
import { ThemeToggle } from '@/app/components/ThemeToggle';
<ThemeToggle />
```

`suppressHydrationWarning` on `<html>` is required: the inline script changes an
attribute before React hydrates, and without it React logs a mismatch.

**Per-space theming:** set `data-theme="bracu"` or `"ewu"` on `<html>` from the
user's space. The dark variants are already defined for both.

---

## 4. Profile page

```
app/profile/[id]/page.tsx          → your app/profile/[id]/page.tsx
app/profile/[id]/ProfileTabs.tsx   → beside it
lib/activity.ts                    → your lib/
lib/heartbeat.ts                   → your lib/
```

`page.tsx` imports `@/lib/activity`. If your `tsconfig.json` has no `@/*` path
alias, either add one:

```json
{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }
```

…or change the imports to relative paths.

**It reads with the anon key under RLS**, so a user only ever sees what the
policies in migration 011 allow. Nothing in the profile page uses the service
role.

---

## 5. Study-time tracking — one line in your classroom page

```tsx
'use client';
import { useHeartbeat } from '@/lib/heartbeat';

export function ClassRoom({ sessionId }: { sessionId: string }) {
  useHeartbeat(sessionId);   // that's it
  return <JitsiEmbed … />;
}
```

From there, `session_attendance`, `study_time_daily`, the streak, the heatmap,
the activity events and both stats views all fill themselves.

---

## 6. Admin panel

```
app/admin/**  → your app/admin/
app/api/cron/route.ts → your app/api/cron/route.ts
```

Needs `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` in your environment, server
side only. See `docs/APPLY-money-layer.md`.

---

## 7. What I could not do for you

- **Match your existing component library.** The new components use plain CSS classes from `tokens.css`. If you use shadcn/ui or similar, the markup is simple enough to re-skin in an hour.
- **Wire the Courses tab.** It needs a query against your `enrollments`/`offerings` shape, which depends on how you already join them. The preview shows the intended layout.
- **Run `tsc` or `next build`.** No network here to install them, and no access to your repo. The SQL is proven by 143 passing tests; the TypeScript is written carefully but unproven against your config. **Run both before deploying.**

---

## 8. Order I would merge in

1. Migrations (they are additive and reversible by dropping the new tables)
2. `tokens.css` + dark mode — visible win, zero risk
3. `useHeartbeat` in the classroom — starts collecting data immediately, so the profile page has something to show
4. Profile page
5. Admin panel

Step 3 before step 4 matters: a profile page launched before any attendance data
exists looks broken, and you only get one first impression with your mentors.
