// The Plan tab: Free vs Docketr Plus ($7/month).
// No payments yet: the Plus button says "Coming soon". Real checkout (Stripe) comes later,
// after Berkeley International Office confirms Helan can take money.
// The free limit is enforced in /api/extract. Accounts in UNLIMITED_EMAILS skip it.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { FREE_LIMIT, PLUS_PRICE, PLUS_YEARLY, isUnlimited } from "@/lib/plan";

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

export default async function PlanPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { count } = await supabase.from("documents").select("id", { count: "exact", head: true });
  const used = count ?? 0;
  const unlimited = isUnlimited(auth.user.email);

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">Start free. Upgrade when your papers outgrow it.</p>

      <div className="plans">
        <section className="box plan">
          <span className="box-label">FREE{unlimited ? "" : " · YOUR PLAN"}</span>
          <div className="plan-price">
            $0<span>/month</span>
          </div>
          <ul className="plan-list">
            {FREE.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {unlimited ? (
            <span className="muted plan-used">
              Your account: unlimited (owner) · {used} documents
            </span>
          ) : (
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
          <span className="box-label">PLUS · MONTHLY</span>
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
          <button className="btn plan-btn" disabled>
            Coming soon
          </button>
        </section>

        <section className="box plan plus">
          <span className="box-label">PLUS · YEARLY · BEST VALUE</span>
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
          <button className="btn plan-btn" disabled>
            Coming soon
          </button>
        </section>
      </div>

      <Footer />
    </main>
  );
}
