# Putting Docketr online with Vercel (step by step)

You do these steps yourself (accounts, keys, money). Never paste a secret key into a chat. Type it only into the Vercel or Supabase screens.

## Before you start: two things to check on vercel.com/pricing

1. **Plan.** Vercel's free Hobby plan is meant for personal, non-commercial use. Docketr takes payments, so plan on **Pro** (about $20 a month; check the current price).
2. **Upload time.** Reading a long PDF can take about a minute, and the upload route allows up to 120 seconds. Check that your plan allows functions to run that long. If not, long uploads can fail.

## Part 1: Put the code on GitHub (private)

1. The work lives on a branch called `feat/reminders-done-snooze`. Merge it into `main` first (ask Claude: "merge into main").
2. On github.com click **New repository**. Name: `docketr-app`. Choose **Private**. Don't add a README. Click **Create**.
3. Push the code (Claude can do this for you if you say "push it"). It never includes `.env.local`, because git ignores that file.

## Part 2: Create the Vercel project

1. Go to vercel.com and **Sign up with GitHub**.
2. **Add New → Project** → pick `docketr-app` → **Import**. Vercel detects Next.js by itself. Leave the build settings as they are.
3. Open **Environment Variables** and add these (name on the left, value on the right). Add them before the first deploy.

| Name | Where to get it | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys | Secret. Set a monthly spend limit there too. |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Public, fine to expose. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys | Public. The `sb_publishable_…` key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → the **secret** key | Secret. Server only. Never put `NEXT_PUBLIC` in front of it. |
| `CRON_SECRET` | You make it up: a long random string | Secret. Vercel sends it to the daily reminder job. |
| `RESEND_API_KEY` | resend.com → API Keys | Secret. |
| `REMINDER_FROM` | Your sending address, e.g. `Docketr <reminders@yourdomain.com>` | Needs a domain verified in Resend. |
| `STRIPE_SECRET_KEY` | dashboard.stripe.com → Developers → API keys | Start with the **test** key (`sk_test_…`). Switch to live when you're ready for real money. |
| `UNLIMITED_EMAILS` | Your own email | Makes your account the owner account (no plan needed, and you see "Your AI costs"). |
| `APP_URL` | Your site address, e.g. `https://docketr-app.vercel.app` | Add it after the first deploy (see below). Use this name, not `NEXT_PUBLIC_APP_URL`: Vercel warns about names starting with NEXT_PUBLIC_ and can refuse to save them. |

4. Click **Deploy**. When it finishes, Vercel gives you an address like `https://docketr-xxxx.vercel.app`.
5. Go to **Settings → Environment Variables**, add `APP_URL` with that address (no slash at the end), then **Deployments → ⋯ → Redeploy**. Emails use this address for their buttons.

## Part 3: Tell your other services the new address

- **Supabase → Authentication → URL Configuration:** set **Site URL** to your Vercel address. Under **Redirect URLs** add `https://YOUR-ADDRESS/**`.
- **Email links that sign people in on any browser:** in Supabase → **Authentication → Email Templates**, change the link in two templates (after the app with `/auth/confirm` is live):
  - **Confirm signup:** make the link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
  - **Reset password:** make the link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
  Replace only the web address inside `href="…"`. The button text stays. Save each template.
- **Google sign-in:** it goes through Supabase, so usually nothing changes in Google. If sign-in fails, check the Supabase redirect list first.
- **Supabase → Authentication → Sign In / Providers → Email:** turn **Confirm email** back **on**.
- **Resend:** add your domain (Domains → Add), then add the DNS records it shows at your domain seller. Wait until it says Verified.
- **Stripe:** no webhook is needed (the app asks Stripe directly). Open Stripe → Settings → Billing → Customer portal and click **Save** once, so "Manage or cancel" works.
- **Daily reminders:** `vercel.json` already schedules `/api/cron/reminders` every day at 16:00 UTC (8am or 9am Pacific). Check it under your Vercel project → **Settings → Cron Jobs**.

## Part 4: Test on the live address (use a throwaway email)

1. Sign up, confirm the email, and see "Start your plan".
2. Pay in Stripe test mode (card 4242 4242 4242 4242, any future date, any code).
3. Upload a document, ask a question, check Settings → credits.
4. Send yourself a test reminder from Settings. Click Mark done in the email.
5. Try New folder, drag a document, Auto-organize.
6. Delete the test account in Settings.

## Part 5: When you're ready for real customers

- Add a custom domain: Vercel → **Settings → Domains**. Then update `APP_URL`, the Supabase Site URL and redirect list, and the Resend sender to match.
- Switch `STRIPE_SECRET_KEY` to the live key, and redeploy.
- Change the landing page, which still says "Free while in beta".
- Read the Terms page once more and decide refunds, price-change notice and governing law.
