// Plan limits, prices, and "which plan is this user on?", in one place.
// Server-only: reads UNLIMITED_EMAILS and STRIPE_SECRET_KEY from .env.local.
//
// How Plus works: each paying user is a Stripe "customer" tagged with their Docketr user id.
// To know if someone is on Plus, we ask Stripe whether that customer has an active subscription.
// Stripe handles renewals and cancellations, so this answer stays correct with no extra syncing.

import Stripe from "stripe";

export const PLUS_PRICE = 7; // dollars per month
export const PLUS_YEARLY = 50; // dollars per year (saves $34 vs paying monthly)
export const FREE_LIMIT = 2; // documents a free account can keep

export type Billing = "monthly" | "yearly";
export type Plan = { kind: "owner" } | { kind: "free" } | { kind: "plus"; billing: Billing; renews: string | null; cancelling: boolean };

// Accounts that skip the free limit (the owner, for testing). Comma-separated emails in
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
  const fallback: Plan = isUnlimited(user.email) ? { kind: "owner" } : { kind: "free" };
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
