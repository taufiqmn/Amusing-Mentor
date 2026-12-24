# Amusing Mentor — shipping guide

Repo → Vercel → Supabase → desktop app → Android app, and how patches flow through all of it.

---

## Short answers first

| You asked | Answer |
|---|---|
| Can you make a Windows **.exe**? | Yes — Tauri wraps the site in a ~5 MB installer. |
| Can you make an Android **.apk**? | Yes — a TWA (Trusted Web Activity) built from your PWA. |
| **Will they update when I push patches?** | **Yes, automatically** — if the wrapper points at your live Vercel URL, every push updates the desktop and Android apps with no rebuild and no re-install. |
| iPhone? | Possible, but needs a Mac and an Apple developer account at $99/year. Do this last. |

The one rule that makes all of this work: **the apps are thin shells around your live website.** You ship web, and the shells follow. You only rebuild a shell when you change its icon, name, or permissions — maybe twice a year.

---

## 1. GitHub

Private repo is correct. Set it up once:

```bash
git init
git branch -M main
git remote add origin git@github.com:<you>/amusing-mentor.git
git push -u origin main
```

Protect `main` so nothing lands unreviewed: **Settings → Branches → Add rule** on `main`, tick *Require a pull request before merging*. Even working alone this is worth it — it gives every change a Vercel preview URL before it touches students.

**Never commit:** `.env`, `.env.local`, anything containing `SUPABASE_SERVICE_ROLE_KEY`. Add to `.gitignore`:

```
.env*
!.env.example
.vercel
node_modules
*.keystore
*.jks
```

Commit a `.env.example` with the key *names* and empty values, so future-you knows what's needed.

---

## 2. Supabase

1. Create the project. **Pick a region deliberately** — see the data-protection note in the strategy document; your current project is in India and Bangladesh's PDPO amendment tightened where certain data may live.
2. Run the migrations from the patch, in filename order.
3. **Settings → API → Exposed schemas → add `am`.** Without this every `.rpc()` call fails. This is the single most common thing to miss.
4. **Database → Extensions → enable `pg_cron`**, then re-run migration 009.
5. Copy three values into Vercel:

| Key | Where it goes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | all environments |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | all environments |
| `SUPABASE_SERVICE_ROLE_KEY` | **server-side only — never `NEXT_PUBLIC_`** |

Also add `CRON_SECRET` (any long random string) for the scheduled-jobs route.

---

## 3. Vercel

Import the GitHub repo. Vercel detects Next.js and needs no build configuration.

What you get automatically:
- **Every push to `main`** → production deploy.
- **Every pull request** → its own preview URL on a real database connection. Test a patch there before merging.
- **Rollback** in one click from the Deployments tab if a release goes wrong. Use it without hesitation; it is faster than fixing forward at 2am.

Add your domain under **Settings → Domains**. You need a real domain (not `*.vercel.app`) before the Android app will work properly — the APK verification step binds to a domain you control.

---

## 4. How patches flow (your other Claude account)

With GitHub, Vercel and Supabase connected to that account, the loop is:

```
You describe the change
   → Claude edits files on a branch, opens a pull request
   → Vercel builds a preview URL automatically
   → you open the preview on your phone and check it
   → merge the PR
   → production updates in ~40 seconds
   → desktop app and Android app show the new version on next launch
```

Three habits that will save you:

1. **One change per pull request.** "Fix the feed spacing" and "change the payout mode" should never be in the same PR — when something breaks you want to know which one did it.
2. **Database migrations are forward-only.** Never edit a migration that has already run in production. Write a new one. The patch's migrations are numbered by timestamp for exactly this reason.
3. **Check the preview on a real phone**, not a desktop browser window resized small. Touch targets and the bottom tab bar behave differently.

---

## 5. Make it installable (PWA) — do this first

Both the desktop app and the Android app build on this, so it is step one, not an extra.

**`public/manifest.webmanifest`**

```json
{
  "name": "Amusing Mentor",
  "short_name": "Mentor",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#f6f8fb",
  "theme_color": "#1d4ed8",
  "orientation": "portrait",
  "icons": [
    { "src": "/icons/192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

Link it in `app/layout.tsx`:

```tsx
export const metadata = {
  manifest: '/manifest.webmanifest',
  themeColor: '#1d4ed8',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Amusing Mentor' },
};
```

Add a service worker (`next-pwa` is the least painful route) so the app opens offline and shows cached notes instead of a blank screen on a bad connection — which, on Dhaka mobile data, matters more than it sounds.

Once this is live, students can already "Add to Home Screen" and get an app-like icon with no store involved. **Ship this before you worry about APKs.**

---

## 6. Android APK

### The recommended path: TWA via PWABuilder

A Trusted Web Activity is a real Android app that renders your site full-screen with no browser chrome. Google supports it, it passes Play review, and **it updates itself whenever you deploy**, because it is showing your live site.

1. Deploy the PWA from step 5 to your real domain.
2. Go to **pwabuilder.com**, enter your URL, click **Package for stores → Android**.
3. Download the bundle. It contains your `.aab` (for Play), a signed `.apk` (for direct install), and a file called `assetlinks.json`.
4. **Publish the asset links file** at `https://yourdomain.com/.well-known/assetlinks.json`. In Next.js, put it at `public/.well-known/assetlinks.json`. Deploy.
5. Install the `.apk` on a phone and check that **no browser address bar appears** at the top. If it does, step 4 did not take effect — that file is what proves you own the domain.

**Keep the signing keystore somewhere safe and backed up.** If you lose it you cannot ever update that app on Play; you would have to publish a new listing and lose your installs. Put it in a password manager, not in the repo.

### Distribution

- **Direct APK** — host it on your site, students enable "install from unknown sources". Free, instant, and genuinely fine for a first campus rollout.
- **Google Play** — $25 one-time developer fee, review takes a few days. Worth doing once you have real usage, because students trust a Play listing.

**One honest warning:** Play's "Minimum Functionality" policy rejects apps that are just a webview with nothing added. A properly configured TWA with asset links is the accepted pattern and normally passes. A lazy Capacitor wrapper pointed at a URL is the pattern that gets rejected. Use the TWA.

### If you need push notifications

TWAs can receive web push on Android. Set up the Web Push API with VAPID keys in the PWA itself — it then works in the browser, the installed PWA and the TWA from one implementation. Do not build a separate native notification stack.

---

## 7. Windows .exe

### Tauri (recommended — about 5 MB)

Tauri uses the webview already installed on Windows instead of bundling a whole browser.

```bash
npm create tauri-app@latest
# choose: TypeScript, and "no framework" — the shell has no UI of its own
```

In `src-tauri/tauri.conf.json`, point it at your live site:

```json
{
  "productName": "Amusing Mentor",
  "identifier": "com.amusingmentor.app",
  "app": {
    "windows": [{
      "title": "Amusing Mentor",
      "url": "https://yourdomain.com",
      "width": 1280,
      "height": 860,
      "minWidth": 380
    }]
  },
  "bundle": { "active": true, "targets": ["msi", "nsis"] }
}
```

```bash
npm run tauri build
```

The installer lands in `src-tauri/target/release/bundle/`.

**Because `url` is your live site, this `.exe` shows new versions the moment you deploy.** You rebuild it only to change the app name, icon or window size.

### Electron (if you need deeper OS integration)

Same idea, ~100 MB instead of ~5 MB. Only worth it if you later need things Tauri cannot reach. For wrapping a website, Tauri wins on every axis that matters here.

### Code signing

An unsigned `.exe` makes Windows SmartScreen show a scary "unrecognised app" warning. A code-signing certificate costs roughly $100–300/year. For a campus tool distributed to people who know you, shipping unsigned and telling students to click "More info → Run anyway" is a reasonable start — but expect some to be put off.

---

## 8. Which shell gets you what

| | PWA | TWA (APK) | Tauri (.exe) |
|---|---|---|---|
| Cost | free | $25 once, optional | free |
| Updates on deploy | yes | **yes** | **yes** |
| Install friction | add to home screen | store or sideload | download + run |
| Push notifications | yes (Android) | yes | limited |
| Offline | yes | yes | yes |
| Build effort | hours | an afternoon | an afternoon |

**Order I would do it in:** PWA → direct APK → Play listing → `.exe` → iOS, if ever.

Your students are on Android phones. The `.exe` matters least; build it when someone actually asks.

---

## 9. What does *not* auto-update

Be clear-eyed about this, because it is the one place the "it just updates" story breaks:

- **App name, icon, splash screen, permissions** — these live in the shell. Changing them means rebuilding and re-distributing the APK or installer.
- **Database migrations** — these run against Supabase, not through Vercel. A deploy that needs a migration must have the migration applied **first**, or production breaks in the gap. Apply the migration, confirm it, then merge the code.
- **Service worker caching** — an aggressive cache can serve an old page after you deploy. Use a network-first strategy for HTML and cache-first only for static assets, or students will report bugs you already fixed.

---

## 10. First week checklist

- [ ] Private repo, branch protection on `main`, `.env*` ignored
- [ ] Supabase project in a deliberate region
- [ ] Migrations applied, schema `am` exposed, `pg_cron` on
- [ ] Vercel connected, env vars set, `SUPABASE_SERVICE_ROLE_KEY` server-side only
- [ ] Real domain attached
- [ ] Manifest, icons, service worker — PWA installs on a phone
- [ ] `assetlinks.json` published, APK installs with no address bar
- [ ] Keystore backed up somewhere you will still have in two years
- [ ] A test payment of ৳10 end to end, and a real payout to a real mentor
- [ ] Rollback tested once, deliberately, while nothing is wrong
