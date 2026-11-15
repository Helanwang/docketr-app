// POST /api/checkout  { billing: "monthly" | "yearly" }
// Opens a Stripe Checkout page for Docketr Plus and returns its link.
// The price is set here (no products to set up in the Stripe dashboard).

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PLUS_PRICE, PLUS_YEARLY, findOrCreateCustomer, getPlan, stripe, stripeReady, stripeTestMode } from "@/lib/plan";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!stripeReady()) {
    return NextResponse.json({ error: "Payments aren't set up yet (no Stripe key)." }, { status: 500 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { billing } = (await request.json().catch(() => ({}))) as { billing?: string };
  if (billing !== "monthly" && billing !== "yearly") {
    return NextResponse.json({ error: "Pick monthly or yearly." }, { status: 400 });
  }

  const plan = await getPlan(auth.user);
  if (plan.kind === "plus") {
    return NextResponse.json({ error: "You're already on Docketr Plus." }, { status: 400 });
  }

  const origin = new URL(request.url).origin;
  try {
    const customer = await findOrCreateCustomer(auth.user);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer: customer.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: (billing === "yearly" ? PLUS_YEARLY : PLUS_PRICE) * 100, // in cents
            recurring: { interval: billing === "yearly" ? "year" : "month" },
            product_data: { name: `Docketr Plus (${billing})` },
          },
        },
      ],
      metadata: { user_id: auth.user.id },
      // Managed Payments (Stripe as seller, handles sales tax) adds 3.5% per payment.
      // Off for now (Helan, 2026-11-14); turn on later when selling in many places.
      managed_payments: { enabled: false },
      success_url: `${origin}/plan?upgraded=1`,
      cancel_url: `${origin}/plan`,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("Stripe checkout failed:", message);
    // In test mode, show Stripe's own reason so setup problems are easy to fix.
    const detail = stripeTestMode() ? ` (Stripe: ${message})` : "";
    return NextResponse.json({ error: `Couldn't open checkout.${detail}` }, { status: 502 });
  }
}
