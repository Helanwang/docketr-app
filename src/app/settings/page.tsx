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

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const [{ count }, { data: profile, error: profileError }, plan, usage] = await Promise.all([
    supabase.from("documents").select("id", { count: "exact", head: true }),
    supabase.from("profiles").select("reminders_enabled").maybeSingle(),
    getPlan(auth.user),
    getUsage(supabase),
  ]);
  const docs = count ?? 0;
  // Owner only (emails in UNLIMITED_EMAILS): what Claude really cost, from the cost log (update-17).
  const isOwner = isUnlimited(auth.user.email);
  const costs = isOwner ? await costSummary(supabase) : null;
  const costsMonth = isOwner ? await costSummary(supabase, monthStart()) : null;
  const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
  const avg = (l: { count: number; total: number }) => (l.count ? usd(l.total / l.count) : "n/a");
  // One credit is worth USD_PER_CREDIT of real cost. "Covered 2.1x" = the credits charged are worth 2.1x the real cost.
  const coverage = (l: { count: number; total: number }, charged: number) =>
    l.count && l.total > 0 ? ` · real cost is ${(l.total / l.count / USD_PER_CREDIT).toFixed(1)} credits' worth, so covered ${((charged * USD_PER_CREDIT) / (l.total / l.count)).toFixed(1)}x` : "";
  const google = auth.user.app_metadata?.provider === "google" || auth.user.identities?.some((i) => i.provider === "google");
  const planText =
    plan.kind === "owner"
      ? "Owner account (no plan needed, no limits)"
      : plan.kind === "plus"
        ? `Docketr (${plan.billing})${plan.cancelling ? `, ends ${plan.renews ?? "at period end"}` : plan.renews ? `, renews ${plan.renews}` : ""}`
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
              <span className="set-key">Sign-in</span>
              <span className="set-val">{google ? "Google" : "Email and password"}</span>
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
            <p className="muted set-note">
              Emails 7 days and 1 day before each deadline or key date, around 8–9am Pacific. Mark a deadline done and it stops.{" "}
              <Link href="/reminders" className="link">See your deadlines</Link>
            </p>
            <RemindersPanel enabled={profile?.reminders_enabled ?? true} resendReady={resendReady()} disabled={Boolean(profileError)} />
          </div>

          <div className="histlist-section"><h3>PLAN</h3></div>
          <div className="box set-box">
            <div className="set-row">
              <span className="set-key">Your plan</span>
              <span className="set-val">{planText}</span>
            </div>
            {plan.kind === "plus" && usage && (
              <div className="set-row">
                <span className="set-key">Used</span>
                <span className="set-val">
                  {usage.used} of {usage.total} credits this month · {usage.left} left (resets {usage.resets})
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
                  <Link href="/plan" className="link">Choose a plan</Link>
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
                    <div className="set-row">
                      <span className="set-key">This month</span>
                      <span className="set-val">{usd((costsMonth?.upload.total ?? 0) + (costsMonth?.question.total ?? 0) + (costsMonth?.other.total ?? 0))} on your account</span>
                    </div>
                    <p className="muted set-note">People only ever see credits, never dollars. A credit is worth about {(USD_PER_CREDIT * 100).toFixed(1)}¢ of real cost (the $4.26 safeguard spread over 100 credits). &quot;Covered 2x&quot; or more means the credits charged are worth at least twice what the call really cost you. Under 1x means that action loses money, so raise its credits.</p>
                  </>
                )}
              </div>
            </>
          )}

          <SharedLinks />

          <div className="histlist-section"><h3>YOUR DATA</h3></div>
          <div className="box set-box">
            <div className="set-row">
              <span className="set-key">Download</span>
              <span className="set-val">
                <a href="/api/export" className="link" download>Download everything (JSON)</a>
              </span>
            </div>
            <p className="muted set-note">
              Your {docs} document{docs === 1 ? "" : "s"} with their details and text, and your question history. Original
              files aren&apos;t in it; download each from its document page.
            </p>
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
