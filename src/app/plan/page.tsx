// The Plan page (opened from Settings): Free vs Docketr Plus ($7/month or $50/year).
// "Upgrade" opens Stripe Checkout; "Manage or cancel" opens Stripe's billing portal.
// Which plan someone is on comes from Stripe (src/lib/plan.ts).
// The free limit is enforced in /api/extract. Accounts in UNLIMITED_EMAILS skip it.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { FREE_LIMIT, PLUS_PRICE, PLUS_YEARLY, getPlan, stripeReady, stripeTestMode, type Billing } from "@/lib/plan";
import { PlanButton } from "./plan-button";

export const dynamic = "force-dynamic";

const FREE = [
  `Up to ${FREE_LIMIT} documents`,
  "Auto-named and filed into folders",
  "Ask questions, answered with the source line",
  "Upload several files at once",
];

const PLUS = [
  "Unlimited documents",
  "Everything in Free",
  "Email reminders 7 days and 1 day before each deadline",
  "Cancel anytime",
];

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ upgraded?: string }> }) {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { upgraded } = await searchParams;
  const { count } = await supabase.from("documents").select("id", { count: "exact", head: true });
  const used = count ?? 0;
  const plan = await getPlan(auth.user);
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
    return <PlanButton action="checkout" billing={billing} label={`Upgrade ${billing}`} />;
  }

  const yours = (b: Billing) => plan.kind === "plus" && plan.billing === b;

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <Link href="/settings" className="link">← Settings</Link>
      <h1 className="page-title">Plan</h1>
      <p className="sub">Start free. Upgrade when your papers outgrow it.</p>

      {upgraded && plan.kind === "plus" && (
        <div className="box plan-note">Welcome to Docketr Plus. You now have unlimited documents.</div>
      )}
      {upgraded && plan.kind !== "plus" && (
        <div className="box plan-note">Payment received. It can take a few seconds to show here, so refresh in a moment.</div>
      )}
      {payReady && stripeTestMode() && (
        <p className="muted plan-test">
          Test mode: no real money. Pay with card 4242 4242 4242 4242, any future date, any 3-digit code.
        </p>
      )}

      <div className="plans">
        <section className="box plan">
          <span className="box-label">FREE{plan.kind === "free" ? " · YOUR PLAN" : ""}</span>
          <div className="plan-price">
            $0<span>/month</span>
          </div>
          <ul className="plan-list">
            {FREE.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {plan.kind === "owner" && (
            <span className="muted plan-used">Your account: unlimited (owner) · {used} documents</span>
          )}
          {plan.kind === "free" && (
            <>
              <div className="plan-meter" aria-label={`${used} of ${FREE_LIMIT} documents used`}>
                <div style={{ width: `${Math.min(100, (used / FREE_LIMIT) * 100)}%` }} />
              </div>
              <span className="muted plan-used">
                {used > FREE_LIMIT
                  ? `${used} documents · over the free limit of ${FREE_LIMIT}`
                  : `${used} of ${FREE_LIMIT} documents used`}
              </span>
            </>
          )}
        </section>

        <section className="box plan">
          <span className="box-label">PLUS · MONTHLY{yours("monthly") ? " · YOUR PLAN" : ""}</span>
          <div className="plan-price">
            ${PLUS_PRICE}
            <span>/month</span>
          </div>
          <span className="muted plan-yearly">Billed monthly</span>
          <ul className="plan-list plus-list">
            {PLUS.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {plusFooter("monthly")}
        </section>

        <section className="box plan plus">
          <span className="box-label">PLUS · YEARLY{yours("yearly") ? " · YOUR PLAN" : " · BEST VALUE"}</span>
          <div className="plan-price">
            ${PLUS_YEARLY}
            <span>/year</span>
          </div>
          <span className="muted plan-yearly">
            About ${(PLUS_YEARLY / 12).toFixed(2)}/month · save ${PLUS_PRICE * 12 - PLUS_YEARLY}
          </span>
          <ul className="plan-list plus-list">
            {PLUS.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {plusFooter("yearly")}
        </section>
      </div>

      <Footer />
    </main>
  );
}
