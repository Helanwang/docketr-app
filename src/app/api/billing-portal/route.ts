// POST /api/billing-portal
// Opens Stripe's own page where a Plus user can change card, switch plan, or cancel.

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { findCustomer, stripe, stripeReady } from "@/lib/plan";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!stripeReady()) return NextResponse.json({ error: "Payments aren't set up yet." }, { status: 500 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const customer = await findCustomer(auth.user);
  if (!customer) return NextResponse.json({ error: "No subscription found." }, { status: 404 });

  try {
    const session = await stripe().billingPortal.sessions.create({
      customer: customer.id,
      return_url: `${new URL(request.url).origin}/plan`,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    console.error("Stripe portal failed:", message);
    // Stripe needs the customer portal saved once in the dashboard before this works.
    return NextResponse.json(
      { error: "Couldn't open the billing page. In Stripe, open Settings → Billing → Customer portal and click Save once." },
      { status: 502 },
    );
  }
}
