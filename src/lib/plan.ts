// Plan limits, prices, and "which plan is this user on?", in one place.
// Server-only: reads UNLIMITED_EMAILS and STRIPE_SECRET_KEY from .env.local.
//
// How Plus works: each paying user is a Stripe "customer" tagged with their Docketr user id.
// To know if someone is on Plus, we ask Stripe whether that customer has an active subscription.
// Stripe handles renewals and cancellations, so this answer stays correct with no extra syncing.

import Stripe from "stripe";

// Docketr has one paid plan, monthly only, and no free version (Helan, 2026-11-30). The free trial added on
// 2026-11-27 is switched off with FREE_TRIAL_ON below; its code is kept so it can be switched back on.
// Prices and limits live here only.
// People see CREDITS, never dollars: the plan includes 100 credits a month, a question uses 1 and an
// upload uses 3. Credits are priced to cover real cost with room to spare (see "Your AI costs" in
// Settings for the comparison). Behind the scenes there is also a dollar safeguard: $5 minus Stripe's
// fee (about $0.48) leaves $4.52, and the AI work pauses once one person's REAL Claude cost reaches
// $4.26 in a month, so even the heaviest user can't cost more than they pay. Everything resets on the 1st.
// Price history: $15 (2026-11-15), $10 after friend feedback (2026-11-24), $5 (Helan, 2026-11-30).
// The safeguard has stayed at $4.26 through these changes.
// (A yearly plan can't meet the profit rule at a discount, so there isn't one.)
export const PLUS_PRICE = 5; // dollars per month
export const PLUS_CREDITS_PER_MONTH = 100; // credits per calendar month
export const CREDITS_PER_UPLOAD = 3; // one new document
export const CREDITS_PER_QUESTION = 1; // one question
export const PLUS_AI_BUDGET_USD = 4.26; // hidden safeguard: real Claude cost per person per month (src/lib/cost.ts)
// What one credit is worth in real Claude cost when the safeguard is fully used (about 4.3 cents).
export const USD_PER_CREDIT = PLUS_AI_BUDGET_USD / PLUS_CREDITS_PER_MONTH;

// Free trial (Helan, 2026-11-27): paying first made it awkward to ask friends to try Docketr, so everyone who signs
// up gets a one-time allowance of credits, no card needed. It does NOT reset. When it's used up, uploads and
// questions pause and the upgrade is shown. Worst case it costs about 65 cents of real Claude cost per person
// (15 credits x about 4.3 cents), and a hidden safeguard stops the AI work at FREE_AI_BUDGET_USD of real cost.
export const FREE_TRIAL_ON = false; // Helan, 2026-11-30: no free version, just a lower price ($5)
export const FREE_CREDITS = 15; // one-time, about 5 documents (only used when FREE_TRIAL_ON)
export const FREE_AI_BUDGET_USD = 0.7; // hidden safeguard: real Claude cost per free person, ever

export type Billing = "monthly" | "yearly";
export type Plan =
  | { kind: "owner" }
  | { kind: "none" }
  | { kind: "free" }
  | { kind: "plus"; billing: Billing; renews: string | null; cancelling: boolean };

// Accounts that skip the plan and limits (the owner, for testing). Comma-separated emails in
// .env.local, e.g. UNLIMITED_EMAILS=me@example.com,friend@example.com
export function isUnlimited(email: string | undefined | null): boolean {
  if (!email) return false;
  const list = (process.env.UNLIMITED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export const stripeReady = () => Boolean(process.env.STRIPE_SECRET_KEY);
export const stripeTestMode = () => (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_");

export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("No Stripe key yet. Add STRIPE_SECRET_KEY to .env.local.");
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

type User = { id: string; email?: string | null };

// The Stripe customer for this Docketr user, or null if they've never started checkout.
export async function findCustomer(user: User): Promise<Stripe.Customer | null> {
  if (!user.email) return null;
  const { data } = await stripe().customers.list({ email: user.email, limit: 10 });
  return data.find((c) => c.metadata?.user_id === user.id) ?? null;
}

export async function findOrCreateCustomer(user: User): Promise<Stripe.Customer> {
  const existing = await findCustomer(user);
  if (existing) return existing;
  return stripe().customers.create({ email: user.email ?? undefined, metadata: { user_id: user.id } });
}

// Checks Stripe first, so the owner can also try paying in test mode and see Plus.
export async function getPlan(user: User): Promise<Plan> {
  // Anyone who isn't the owner or paying has no plan (or the free trial, if FREE_TRIAL_ON).
  const fallback: Plan = isUnlimited(user.email) ? { kind: "owner" } : FREE_TRIAL_ON ? { kind: "free" } : { kind: "none" };
  if (!stripeReady()) return fallback;
  try {
    const customer = await findCustomer(user);
    if (!customer) return fallback;
    const { data } = await stripe().subscriptions.list({ customer: customer.id, status: "all", limit: 10 });
    const sub = data.find((s) => s.status === "active" || s.status === "trialing" || s.status === "past_due");
    if (!sub) return fallback;
    const item = sub.items.data[0];
    const billing: Billing = item?.price.recurring?.interval === "year" ? "yearly" : "monthly";
    const end = (item as { current_period_end?: number } | undefined)?.current_period_end;
    return {
      kind: "plus",
      billing,
      renews: end ? new Date(end * 1000).toLocaleDateString() : null,
      cancelling: Boolean(sub.cancel_at_period_end || sub.cancel_at),
    };
  } catch (e) {
    // If Stripe can't be reached, fall back rather than crash the page.
    console.error("Stripe plan check failed:", e instanceof Error ? e.message : e);
    return fallback;
  }
}

// Can this account upload, ask and get reminders? Owner, paying and free-trial accounts. (Whether a free
// account still has credits left is checked separately, in src/lib/usage.ts.)
export const hasAccess = (plan: Plan) => plan.kind !== "none";
