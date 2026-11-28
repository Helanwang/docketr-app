// The Settings tab: your account, reminders, plan, your data, and deleting everything.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { CREDITS_PER_QUESTION, CREDITS_PER_UPLOAD, USD_PER_CREDIT, getPlan, isUnlimited } from "@/lib/plan";
import { getUsage, monthStart } from "@/lib/usage";
import { costSummary } from "@/lib/cost-summary";
import { resendReady } from "@/lib/reminders";
import { Header } from "../detail";
import { RemindersPanel } from "../reminders/panel";
import { PlanButton } from "../plan/plan-button";
import { DeleteAccount } from "../account/delete-account";
import { ChangePassword } from "./change-password";
import { SharedLinks } from "./shared-links";
import { DisplayLink } from "./display-link";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const [{ data: profile, error: profileError }, plan] = await Promise.all([
    supabase.from("profiles").select("reminders_enabled").maybeSingle(),
    getPlan(auth.user),
  ]);
  const usage = await getUsage(supabase, new Date(), plan);
  // Owner only (emails in UNLIMITED_EMAILS): what Claude really cost, from the cost log (update-17).
  const isOwner = isUnlimited(auth.user.email);
  const costs = isOwner ? await costSummary(supabase) : null;
  const costsMonth = isOwner ? await costSummary(supabase, monthStart()) : null;
  const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
  const avg = (l: { count: number; total: number }) => (l.count ? usd(l.total / l.count) : "n/a");
  // One credit is worth USD_PER_CREDIT of real cost. "Covered 2.1x" = the credits charged are worth 2.1x the real cost.
  const coverage = (l: { count: number; total: number }, charged: number) =>
    l.count && l.total > 0 ? ` · real cost is ${(l.total / l.count / USD_PER_CREDIT).toFixed(1)} credits' worth, so covered ${((charged * USD_PER_CREDIT) / (l.total / l.count)).toFixed(1)}x` : "";
  const covered = (l: { count: number; total: number }, charged: number) =>
    l.count && l.total > 0 ? `${((charged * USD_PER_CREDIT) / (l.total / l.count)).toFixed(1)}x` : "";
  const planText =
    plan.kind === "owner"
      ? "Owner account (no plan needed, no limits)"
      : plan.kind === "plus"
        ? `Docketr (${plan.billing})${plan.cancelling ? `, ends ${plan.renews ?? "at period end"}` : plan.renews ? `, renews ${plan.renews}` : ""}`
        : plan.kind === "free"
          ? "Free trial"
          : "No active plan";
  return (
    <main className="wrap">
      <Header email={auth.user.email} />

      <section className="results histlist">
        <div className="histlist-box">
          <div className="histlist-section"><h3>ACCOUNT</h3></div>
          <div className="box set-box">
            <div className="set-row">
              <span className="set-key">Email</span>
              <span className="set-val">{auth.user.email}</span>
            </div>
            <div className="set-row">
              <span className="set-key">Password</span>
              <ChangePassword />
            </div>
            <div className="set-row">
              <span className="set-key">This device</span>
              <form action="/auth/signout" method="post"><button type="submit" className="link">Sign out</button></form>
            </div>
          </div>

          <div className="histlist-section"><h3>REMINDERS</h3></div>
          <div className="box set-box">
            <RemindersPanel enabled={profile?.reminders_enabled ?? true} resendReady={resendReady()} disabled={Boolean(profileError)} />
          </div>

          <div className="histlist-section"><h3>PLAN</h3></div>
          <div className="box set-box">
            <div className="set-row">
              <span className="set-key">Your plan</span>
              <span className="set-val">{planText}</span>
            </div>
            {(plan.kind === "plus" || plan.kind === "free") && usage && (
              <div className="set-row">
                <span className="set-key">Used</span>
                <span className="set-val">
                  {plan.kind === "free"
                    ? `${usage.used} of ${usage.total} free credits · ${usage.left} left (one-time, they don't reset)`
                    : `${usage.used} of ${usage.total} credits this month · ${usage.left} left (resets ${usage.resets})`}
                </span>
              </div>
            )}
            <div className="set-row">
              <span className="set-key">Billing</span>
              <span className="set-val set-actions">
                {plan.kind === "plus" ? (
                  <>
                    <PlanButton action="portal" label="Manage or cancel" compact />
                    <Link href="/plan" className="link">Compare plans</Link>
                  </>
                ) : (
                  <Link href="/plan" className="link">{plan.kind === "free" ? "See the paid plan" : "Choose a plan"}</Link>
                )}
              </span>
            </div>
          </div>

          {isOwner && (
            <>
              <div className="histlist-section"><h3>YOUR AI COSTS (OWNER ONLY)</h3></div>
              <div className="box set-box">
                {!costs ? (
                  <p className="muted set-note">The cost log isn&apos;t set up yet. Run supabase/update-17-costs.sql in Supabase. After that, every upload and question is recorded here with its real cost.</p>
                ) : (
                  <>
                    {/* One line by default; the full breakdown opens on click (Helan, 2026-11-18). */}
                    <details className="set-fold">
                      <summary className="set-row">
                        <span className="set-key">This month</span>
                        <span className="set-val">
                          {usd((costsMonth?.upload.total ?? 0) + (costsMonth?.question.total ?? 0) + (costsMonth?.other.total ?? 0))} real cost
                          {covered(costs.upload, CREDITS_PER_UPLOAD) && ` · covered ${covered(costs.upload, CREDITS_PER_UPLOAD)} on uploads`}
                          {covered(costs.question, CREDITS_PER_QUESTION) && `, ${covered(costs.question, CREDITS_PER_QUESTION)} on questions`}
                          <span className="set-fold-hint"> Details</span>
                        </span>
                      </summary>
                      <div className="set-row">
                        <span className="set-key">Per upload</span>
                        <span className="set-val">{avg(costs.upload)} real cost · {costs.upload.count} so far · {usd(costs.upload.total)} total</span>
                      </div>
                      <div className="set-row">
                        <span className="set-key">Credits charged</span>
                        <span className="set-val">{CREDITS_PER_UPLOAD} per upload{coverage(costs.upload, CREDITS_PER_UPLOAD)}</span>
                      </div>
                      <div className="set-row">
                        <span className="set-key">Per question</span>
                        <span className="set-val">{avg(costs.question)} real cost · {costs.question.count} so far · {usd(costs.question.total)} total</span>
                      </div>
                      <div className="set-row">
                        <span className="set-key">Credits charged</span>
                        <span className="set-val">{CREDITS_PER_QUESTION} per question{coverage(costs.question, CREDITS_PER_QUESTION)}</span>
                      </div>
                      <p className="muted set-note">Covered 2x or more is healthy; under 1x loses money.</p>
                    </details>
                  </>
                )}
              </div>
            </>
          )}

          <SharedLinks />

          <DisplayLink />

          <div className="histlist-section"><h3>YOUR DATA</h3></div>
          <div className="box set-box">
            <div className="set-row">
              <span className="set-key">Download</span>
              <span className="set-val">
                <a href="/api/export" className="link" download>Download everything (JSON)</a>
              </span>
            </div>
            <div className="set-row">
              <span className="set-key">Privacy</span>
              <span className="set-val"><Link href="/privacy" className="link">What Docketr keeps</Link></span>
            </div>
            <div className="set-row">
              <span className="set-key">Terms</span>
              <span className="set-val"><Link href="/terms" className="link">Terms of service</Link></span>
            </div>
            <div className="set-row">
              <span className="set-key">Feedback</span>
              <span className="set-val"><Link href="/feedback" className="link">Send feedback</Link></span>
            </div>
          </div>

          <div className="histlist-section"><h3>DELETE</h3></div>
          <div className="box set-box">
            <DeleteAccount />
          </div>
        </div>
      </section>
    </main>
  );
}
