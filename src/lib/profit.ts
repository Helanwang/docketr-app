// The weekly profit check (Helan, 2026-11-19: "just give me a profit check, maybe weekly").
// Added to Monday's daily summary (src/lib/summary.ts). For one period:
//   money in (Stripe charges, minus refunds) - Stripe fees - Claude cost - fixed costs = profit,
// plus profit per paying person, checked against the rule "keep at least $10 a month per paying user".
// Stripe numbers come from Stripe's own ledger (balance transactions), so fees are the real ones.
// Fixed costs: Vercel Pro at $20 a month, counted for the share of the month in the period.
// Server-only.

import type { SupabaseClient } from "@supabase/supabase-js";
import { stripe, stripeReady } from "@/lib/plan";

export const VERCEL_PER_MONTH = 20;
export const KEEP_PER_USER = 10; // the profit rule in plan.ts

export type Profit = {
  label: string;
  gross: number; // charges paid, minus refunds
  stripeFees: number;
  claude: number;
  fixed: number;
  profit: number;
  payers: number;
  perPayer: number | null; // profit per paying person, scaled to a month
  stripeOk: boolean;
};

const DAY = 24 * 60 * 60 * 1000;

async function claudeCost(admin: SupabaseClient, since: Date, until: Date): Promise<number> {
  let total = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("ai_costs")
      .select("cost_usd")
      .gte("created_at", since.toISOString())
      .lt("created_at", until.toISOString())
      .order("created_at")
      .range(from, from + 999);
    if (error) return total;
    for (const r of data ?? []) total += Number(r.cost_usd);
    if (!data || data.length < 1000) return total;
  }
}

// Stripe ledger for the period: charges and refunds, with Stripe's real fees. Amounts are in cents.
async function stripeMoney(since: Date, until: Date): Promise<{ gross: number; fees: number; ok: boolean }> {
  if (!stripeReady()) return { gross: 0, fees: 0, ok: false };
  try {
    let gross = 0;
    let fees = 0;
    for await (const t of stripe().balanceTransactions.list({
      created: { gte: Math.floor(since.getTime() / 1000), lt: Math.floor(until.getTime() / 1000) },
      limit: 100,
    })) {
      if (t.type === "charge" || t.type === "payment" || t.type === "refund" || t.type === "payment_refund") {
        gross += t.amount; // refunds are negative
        fees += t.fee;
      } else if (t.type === "stripe_fee") {
        fees += -t.amount; // e.g. Billing fees charged separately
      }
    }
    return { gross: gross / 100, fees: fees / 100, ok: true };
  } catch (e) {
    console.error("Profit check: Stripe read failed:", e instanceof Error ? e.message : e);
    return { gross: 0, fees: 0, ok: false };
  }
}

export async function profitFor(admin: SupabaseClient, label: string, since: Date, until: Date, payers: number): Promise<Profit> {
  const [money, claude] = await Promise.all([stripeMoney(since, until), claudeCost(admin, since, until)]);
  const days = (until.getTime() - since.getTime()) / DAY;
  const fixed = (VERCEL_PER_MONTH * days) / 30;
  const profit = money.gross - money.fees - claude - fixed;
  // Per payer, as a monthly figure: (money from payers - their fees - Claude) / payers, scaled to 30 days.
  // Fixed costs are left out here, because the $10 rule is about each person's own margin.
  const perPayer = payers > 0 ? ((money.gross - money.fees - claude) / payers) * (30 / days) : null;
  return { label, gross: money.gross, stripeFees: money.fees, claude, fixed, profit, payers, perPayer, stripeOk: money.ok };
}

export function profitText(list: Profit[]): string[] {
  const m = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;
  const out = ["WEEKLY PROFIT CHECK"];
  for (const p of list) {
    out.push(
      `${p.label}: money in ${m(p.gross)} - Stripe fees ${m(p.stripeFees)} - Claude ${m(p.claude)} - Vercel ${m(p.fixed)} = profit ${m(p.profit)}`,
    );
  }
  const last = list[list.length - 1];
  if (last?.perPayer !== null && last) {
    const ok = last.perPayer! >= KEEP_PER_USER;
    out.push(`Per paying person (monthly): ${m(last.perPayer!)} ${ok ? "✓ meets" : "✗ below"} the $${KEEP_PER_USER} rule (${last.payers} paying)`);
  } else {
    out.push("No paying users yet, so there's no per-person margin to check.");
  }
  if (list.some((p) => !p.stripeOk)) out.push("(Couldn't read Stripe this time, so money in and fees show $0.)");
  return out;
}

export function profitHtml(list: Profit[]): string {
  const m = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;
  const td = "padding:6px 8px;border-bottom:1px solid #ddd;text-align:right;";
  const th = td + "font-weight:600;border-bottom:2px solid #222;";
  const rows = list
    .map(
      (p) =>
        `<tr><td style="${td}text-align:left;">${p.label}</td><td style="${td}">${m(p.gross)}</td><td style="${td}">${m(p.stripeFees)}</td><td style="${td}">${m(p.claude)}</td><td style="${td}">${m(p.fixed)}</td><td style="${td}font-weight:600;${p.profit < 0 ? "color:#b3261e;" : ""}">${m(p.profit)}</td></tr>`,
    )
    .join("");
  const last = list[list.length - 1];
  const rule =
    last && last.perPayer !== null
      ? `Per paying person (monthly): <b>${m(last.perPayer)}</b> ${last.perPayer >= KEEP_PER_USER ? "✓ meets" : `<span style="color:#b3261e;">✗ below</span>`} the $${KEEP_PER_USER} rule (${last.payers} paying).`
      : "No paying users yet, so there's no per-person margin to check.";
  return `<h3 style="margin:16px 0 6px;">Weekly profit check</h3>
<table style="border-collapse:collapse;font-size:13px;">
<tr><th style="${th}text-align:left;">Period</th><th style="${th}">Money in</th><th style="${th}">Stripe fees</th><th style="${th}">Claude</th><th style="${th}">Vercel</th><th style="${th}">Profit</th></tr>
${rows}</table>
<p style="margin:6px 0 0;">${rule}</p>
${list.some((p) => !p.stripeOk) ? `<p style="margin:4px 0 0;color:#777;font-size:12px;">Couldn't read Stripe this time, so money in and fees show $0.</p>` : ""}`;
}
