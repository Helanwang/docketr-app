# Docketr app (version 1, web)

Sign in, upload a photo or PDF of a document. Claude reads it and shows the dates, amounts, names and deadlines, each with the exact line it came from. Each user's documents are saved privately and only they can see them.

## How the code is laid out

| File | What it does |
|---|---|
| `src/app/page.tsx` | The screen: upload box and results. |
| `src/app/globals.css` | Docketr's look (colors, fonts, boxes). |
| `src/app/api/extract/route.ts` | The back-end door. Checks the file, sends it to Claude, returns the details. |
| `src/lib/extract.ts` | The instructions to Claude and the shape of the answer. Edit `INSTRUCTIONS` here to change what gets pulled out. |
| `src/app/manifest.ts` | Makes it installable ("Add to Home Screen"). |
| `src/app/ask.tsx` + `src/app/api/ask/route.ts` | The Ask box: answers questions from your documents, with the exact quoted source line. |
| `src/app/reminders/` + `src/lib/reminders.ts` | Reminders tab, email template, and which deadlines are due. |
| `src/app/api/cron/reminders/route.ts` | The daily job that emails reminders (7 days and 1 day before). |
| `src/app/login/page.tsx` | Sign in / sign up. |
| `src/app/documents/[id]/` | One saved document and its delete button. |
| `src/middleware.ts` | Sends signed-out visitors to the sign-in page. |
| `src/lib/supabase/` | Connects the app to Supabase (database, storage, sign-in). |
| `supabase/update-2-full-text.sql` | One-time update for projects created before the Ask feature (adds the full-text column). |
| `supabase/schema.sql` | Sets up the database table, private storage, and the "only the owner can read it" rules. |
| `.env.local` | Your secret keys. Never shared, never uploaded (git ignores it). |

## One-time setup: your Claude API key

You do these steps yourself. It's your account and your money.

1. Go to https://console.anthropic.com and sign up. This is separate from your Claude chat subscription.
2. Go to **Settings → Billing** and add credit. $5 is plenty to start: one document costs roughly 2–10 cents.
3. Optional but smart: in **Settings → Limits**, set a monthly spend limit (e.g. $10) so nothing surprises you.
4. Go to **Settings → API Keys → Create Key**. Name it `docketr-local`. Copy it (it starts with `sk-ant-`). You only see it once.
5. In Finder, open `founder-ideas/docketr-app/`. Create a file named `.env.local` (with the dot) containing one line:

   ```
   ANTHROPIC_API_KEY=paste-your-key-here
   ```

   Easiest way: in Terminal, run this, then paste your key after the `=` in the file that opens:

   ```bash
   cd ~/Documents/AI-OS/founder-ideas/docketr-app && echo "ANTHROPIC_API_KEY=" > .env.local && open -e .env.local
   ```

   Don't paste the key into a chat with Claude. Keys stay on your laptop.

## One-time setup: Supabase (sign-in, database, private files)

You do these steps yourself. The free plan is enough for testing.

1. Go to https://supabase.com and sign up (GitHub or email).
2. **New project**. Name: `docketr`. Pick a database password and save it in your password manager (you won't need it in the app). Region: West US. Wait about 2 minutes for it to finish.
3. Left menu → **SQL Editor** → **New query**. Open `supabase/schema.sql` from this folder, copy everything, paste it in, click **Run**. It should say "Success". This creates the documents table, the private storage, and the privacy rules.
4. Left menu → **Authentication** → **Sign In / Providers** → **Email**. Turn **off** "Confirm email" (for testing only; turn it back on before real users) and save. Otherwise Supabase's free email limit blocks sign-ups.
5. Left menu → **Project Settings** → **API Keys**. You need two things: the **Project URL** and the **publishable key** (starts with `sb_publishable_`; on older projects it's called the "anon" key). Both are safe to put in the app. Never use the `secret` / `service_role` key.
6. Add them to `.env.local` (open it with `open -e .env.local`) as two new lines, no spaces around `=`:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
7. Stop the app (Ctrl+C) and start it again so it picks up the new lines.

## One-time setup: Resend (email reminders)

You do these steps yourself. The free plan is enough.

1. Go to https://resend.com and sign up **with the same email you use to sign in to Docketr**. Without a verified domain, Resend only delivers to the email you signed up with.
2. Left menu → **API Keys** → **Create API Key**. Name: `docketr-local`. Permission: **Sending access**. Copy it (starts with `re_`). It's only shown once.
3. Add it to `.env.local` as a new line: `RESEND_API_KEY=re_...` then restart the app.
4. Supabase → SQL Editor: run `supabase/update-6-reminders.sql` (adds the reminder settings and the "already sent" log).
5. Supabase → SQL Editor: also run `supabase/update-12-deadline-status.sql` (adds Mark done and Snooze).
   Also run `supabase/update-16-usage.sql`: it counts uploads and questions so the plan credits hold (100 credits a month; a question uses 1, an upload uses 3).
   Also run `supabase/update-17-costs.sql`: it saves the real dollar cost of every upload and question, and powers the monthly usage budget ($4.26 of real Claude cost per person) and the "Your AI costs" box in Settings. Until it's run, the limits are not enforced.
   Also run `supabase/update-18-feedback.sql`: it makes the Feedback form work. Messages land in Supabase → Table Editor → `feedback`.
6. Open the **Reminders** tab and click **Send test email**.

Online, also set `NEXT_PUBLIC_APP_URL` to your real site address. The buttons in reminder emails use it, and without it they point at localhost.

Later, when the app is online (Vercel), the daily job needs two more settings there: `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → the secret key; server only, never in the browser) and `CRON_SECRET` (any long random string). `vercel.json` already schedules the job for 8-9am Pacific every day.

## Run it

```bash
cd ~/Documents/AI-OS/founder-ideas/docketr-app && npm run dev
```

Then open http://localhost:3000. Stop it with Ctrl+C in Terminal.

## Privacy notes

- Originals live in a private Supabase bucket, in a folder named after the user. Only short-lived signed links can open them.
- The database blocks reading anyone else's rows (Row Level Security), even if the app code had a bug.
- The server never logs document contents.
- "Delete this document" removes the details and the original file.
- Anthropic does not train on API data by default (check their current commercial terms before launch).

## Next steps (later sessions)

1. Put it online (Vercel) for waitlist testers.

## Checking the production build (before going online)

The dev server (`npm run dev`) can behave differently from the real site. To check the real thing without touching the dev server:

```bash
cd ~/Documents/AI-OS/founder-ideas/docketr-app && NEXT_DIST_DIR=.next-prod npx next build --turbopack && NEXT_DIST_DIR=.next-prod npx next start -p 3100
```

Then open http://localhost:3100 (you stay signed in, because cookies are shared across ports on localhost). On 2026-11-15 this build passed, and 42 page loads across 7 pages all returned 200.
