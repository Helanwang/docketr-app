// The Settings tab: your account, reminders, plan, your data, and deleting everything.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { FREE_LIMIT, getPlan } from "@/lib/plan";
import { resendReady } from "@/lib/reminders";
import { Header } from "../detail";
import { Footer } from "../footer";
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

  const [{ count }, { data: profile, error: profileError }, plan] = await Promise.all([
    supabase.from("documents").select("id", { count: "exact", head: true }),
    supabase.from("profiles").select("reminders_enabled").maybeSingle(),
    getPlan(auth.user),
  ]);
  const docs = count ?? 0;
  const google = auth.user.app_metadata?.provider === "google" || auth.user.identities?.some((i) => i.provider === "google");
  const planText =
    plan.kind === "owner"
      ? "Owner account (no document limit)"
      : plan.kind === "plus"
        ? `Docketr Plus (${plan.billing})${plan.cancelling ? `, ends ${plan.renews ?? "at period end"}` : plan.renews ? `, renews ${plan.renews}` : ""}`
        : `Free: ${docs} of ${FREE_LIMIT} documents used`;

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <h1 className="page-title">Settings</h1>
      <p className="sub">Your account, reminders, plan, shared links and data.</p>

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
            <div className="set-row">
              <span className="set-key">Billing</span>
              <span className="set-val set-actions">
                {plan.kind === "plus" ? (
                  <>
                    <PlanButton action="portal" label="Manage or cancel" compact />
                    <Link href="/plan" className="link">Compare plans</Link>
                  </>
                ) : (
                  <Link href="/plan" className="link">See plans and upgrade</Link>
                )}
              </span>
            </div>
          </div>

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
          </div>

          <div className="histlist-section"><h3>DELETE</h3></div>
          <div className="box set-box">
            <DeleteAccount />
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
