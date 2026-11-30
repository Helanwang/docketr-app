// The Plan page (opened from Settings): one paid plan, Docketr, $5/month. No free version (the free trial is off, see FREE_TRIAL_ON). No yearly plan.
// "Start" opens Stripe Checkout; "Manage or cancel" opens Stripe's billing portal.
// Which plan someone is on comes from Stripe (src/lib/plan.ts). Limits are enforced in src/lib/usage.ts.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import {
  PLUS_PRICE,
  CREDITS_PER_QUESTION,
  CREDITS_PER_UPLOAD,
  PLUS_CREDITS_PER_MONTH,
  FREE_CREDITS,
  FREE_TRIAL_ON,
  getPlan,
  stripeReady,
  stripeTestMode,
  type Billing,
} from "@/lib/plan";
import { getUsage } from "@/lib/usage";
import { PlanButton } from "./plan-button";

export const dynamic = "force-dynamic";

const INCLUDED = [
  "Every document read, named and filed into folders, with the exact line each detail came from",
  `${PLUS_CREDITS_PER_MONTH} credits a month to use however you like`,
  `A question uses ${CREDITS_PER_QUESTION} credit and a new document uses ${CREDITS_PER_UPLOAD} (about ${Math.floor(PLUS_CREDITS_PER_MONTH / CREDITS_PER_UPLOAD)} documents, or ${Math.floor(PLUS_CREDITS_PER_MONTH / CREDITS_PER_QUESTION)} questions, or a mix)`,
  "Email reminders 7 days and 1 day before each deadline and key date",
  "Download or delete everything any time",
  "Cancel anytime",
];

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ upgraded?: string }> }) {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { upgraded } = await searchParams;
  const plan = await getPlan(auth.user);
  const usage = plan.kind === "plus" || plan.kind === "free" ? await getUsage(supabase, new Date(), plan) : null;
  const payReady = stripeReady();

  // The button at the bottom of each Plus box.
  function plusFooter(billing: Billing) {
    if (plan.kind === "plus") {
      return plan.billing === billing ? (
        <>
          <span className="muted plan-used">
            {plan.cancelling ? `Ends ${plan.renews ?? "at period end"}` : plan.renews ? `Renews ${plan.renews}` : "Active"}
          </span>
          <PlanButton action="portal" label="Manage or cancel" />
        </>
      ) : (
        <PlanButton action="portal" label={`Switch to ${billing}`} />
      );
    }
    if (!payReady) {
      return (
        <button className="btn plan-btn" disabled>
          Coming soon
        </button>
      );
    }
    return <PlanButton action="checkout" billing={billing} label={billing === "yearly" ? "Start yearly" : "Start monthly"} />;
  }


  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <Link href="/settings" className="link">← Settings</Link>
      <p className="sub">
        {FREE_TRIAL_ON ? `Everyone starts with ${FREE_CREDITS} free credits to try Docketr, no card needed. The paid plan has everything included, billed monthly.` : "One plan with everything included, billed monthly."} You can cancel anytime and keep your plan until the end of the month you paid for. Payments are not refunded (see{" "}
        <Link href="/terms" className="link">Terms</Link>).
      </p>

      {upgraded && plan.kind === "plus" && (
        <div className="box plan-note">Welcome to Docketr. You can upload and ask now.</div>
      )}
      {upgraded && plan.kind !== "plus" && (
        <div className="box plan-note">Payment received. It can take a few seconds to show here, so refresh in a moment.</div>
      )}
      {plan.kind === "free" && !upgraded && usage && (
        <div className="box plan-note">
          {usage.left > 0
            ? `You're on the free trial: ${usage.left} of ${usage.total} free credits left. Start the plan whenever you like to get ${PLUS_CREDITS_PER_MONTH} credits every month.`
            : `You've used your ${usage.total} free credits. Start the plan to keep uploading and asking. You can still view, download and delete what you saved.`}
        </div>
      )}
      {plan.kind === "none" && !upgraded && (
        <div className="box plan-note">You don&apos;t have an active plan yet. Pick one to upload documents and ask questions. You can still view, download and delete what you saved.</div>
      )}
      {payReady && stripeTestMode() && (
        <p className="muted plan-test">
          Test mode: no real money. Pay with card 4242 4242 4242 4242, any future date, any 3-digit code.
        </p>
      )}

      {plan.kind === "owner" && <p className="muted plan-used">Your account is the owner account: no plan needed, no limits.</p>}
      {usage && plan.kind === "plus" && (
        <p className="muted plan-used">
          Credits this month: {usage.used} of {usage.total} used · {usage.left} left (they reset {usage.resets}).
        </p>
      )}

      <div className="plans">
        <section className="box plan">
          <span className="box-label">DOCKETR{plan.kind === "plus" ? " · YOUR PLAN" : ""}</span>
          <div className="plan-price">
            ${PLUS_PRICE}
            <span>/month</span>
          </div>
          <span className="muted plan-yearly">Billed monthly · cancel anytime · no refunds</span>
          <ul className="plan-list plus-list">
            {INCLUDED.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {plusFooter("monthly")}
        </section>

      </div>

    </main>
  );
}
