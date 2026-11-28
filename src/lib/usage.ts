// Plan credits in action: every upload and question uses credits, and the check says no when the
// month's credits are used up. Server-only. Credits reset on the 1st of each month.
// Every upload and question adds a row to usage_events (supabase/update-16-usage.sql); credits used =
// uploads x CREDITS_PER_UPLOAD + questions x CREDITS_PER_QUESTION.
// Owner accounts skip all of this. Free-trial accounts get a one-time allowance (FREE_CREDITS) that never resets.
//
// How a check works: count first (so a blocked request adds nothing), then add the rows, then count
// again (so several requests arriving at once can't all sneak under the limit).
// If the usage table hasn't been created yet, the check lets the request through and logs a warning,
// so the app keeps working until update-16 is run.
//
// There is also a hidden dollar safeguard (PLUS_AI_BUDGET_USD): once one person's real Claude cost for the
// month reaches it, the AI work pauses. People are never shown dollar amounts, only credits.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CREDITS_PER_QUESTION,
  CREDITS_PER_UPLOAD,
  FREE_AI_BUDGET_USD,
  FREE_CREDITS,
  PLUS_AI_BUDGET_USD,
  PLUS_CREDITS_PER_MONTH,
  type Plan,
} from "@/lib/plan";

export type QuotaKind = "upload" | "question";
export type Quota = { ok: true } | { ok: false; message: string; status: number };

export const NO_PLAN_MESSAGE = "Docketr needs an active plan to upload documents or answer questions. Start yours in Settings (Plan).";

export const creditsFor = (kind: QuotaKind, amount = 1) => (kind === "upload" ? CREDITS_PER_UPLOAD : CREDITS_PER_QUESTION) * amount;

// Calendar month in UTC: credits reset on the 1st.
export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
export function nextMonthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

const prettyDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

async function countSince(db: SupabaseClient, kind: QuotaKind, since: Date): Promise<number | null> {
  const { count, error } = await db
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("kind", kind)
    .gte("created_at", since.toISOString());
  // A missing table can come back as no error and no count (HEAD requests carry no error body),
  // so "no count" means "not available", never "zero".
  return error || count === null ? null : count;
}

// Free-trial credits never reset, so they are counted from the beginning of time.
const EPOCH = new Date(0);

// Credits used since `since` (the 1st of this month for paying accounts, ever for the free trial).
// Null if the usage table isn't there yet.
async function creditsUsed(db: SupabaseClient, since: Date): Promise<number | null> {
  const [uploads, questions] = await Promise.all([countSince(db, "upload", since), countSince(db, "question", since)]);
  if (uploads === null || questions === null) return null;
  return uploads * CREDITS_PER_UPLOAD + questions * CREDITS_PER_QUESTION;
}

function blocked(kind: QuotaKind, need: number, used: number, now: Date): Quota {
  const left = Math.max(0, PLUS_CREDITS_PER_MONTH - used);
  const resets = prettyDay(nextMonthStart(now));
  return {
    ok: false,
    status: 429,
    message:
      left > 0
        ? `That needs ${need} credits and you have ${left} left this month. Your plan includes ${PLUS_CREDITS_PER_MONTH} credits a month, and they reset on ${resets}.${kind === "upload" && need > CREDITS_PER_UPLOAD ? " Choose fewer files." : ""}`
        : `You've used your ${PLUS_CREDITS_PER_MONTH} credits for this month. They reset on ${resets}. You can still view, download and delete your documents.`,
  };
}

const UPGRADE_HINT = "Upgrade in Settings (Plan) to keep going.";

// The free trial is used up (or this request needs more than what's left).
function blockedFree(need: number, used: number): Quota {
  const left = Math.max(0, FREE_CREDITS - used);
  return {
    ok: false,
    status: 402,
    message:
      left > 0
        ? `That needs ${need} credits and you have ${left} free credit${left === 1 ? "" : "s"} left. Try fewer files, or ${UPGRADE_HINT.toLowerCase()}`
        : `You've used your ${FREE_CREDITS} free credits. ${UPGRADE_HINT} You can still view, download and delete your documents.`,
  };
}

// Real Claude cost since `since`, in dollars. Null if the cost log table isn't there yet.
export async function spentSince(db: SupabaseClient, since: Date): Promise<number | null> {
  const { data, error } = await db
    .from("ai_costs")
    .select("cost_usd")
    .gte("created_at", since.toISOString())
    .limit(10000);
  if (error || !data) return null;
  return data.reduce((sum, r) => sum + Number(r.cost_usd), 0);
}

// Real Claude cost this month, in dollars.
export const spentThisMonth = (db: SupabaseClient, now = new Date()) => spentSince(db, monthStart(now));

// Reserve credits for `amount` uploads or questions, or say why not.
// Paying accounts get PLUS_CREDITS_PER_MONTH, reset on the 1st. Free-trial accounts get FREE_CREDITS once, ever.
export async function takeQuota(db: SupabaseClient, plan: Plan, kind: QuotaKind, amount = 1, now = new Date()): Promise<Quota> {
  if (plan.kind === "owner") return { ok: true };
  if (plan.kind === "none") return { ok: false, status: 402, message: NO_PLAN_MESSAGE };

  const free = plan.kind === "free";
  const limit = free ? FREE_CREDITS : PLUS_CREDITS_PER_MONTH;
  const since = free ? EPOCH : monthStart(now);
  const budget = free ? FREE_AI_BUDGET_USD : PLUS_AI_BUDGET_USD;
  const stop = (need: number, used: number) => (free ? blockedFree(need, used) : blocked(kind, need, used, now));

  const need = creditsFor(kind, amount);
  const before = await creditsUsed(db, since);
  if (before === null) {
    console.error("Usage check skipped: run supabase/update-16-usage.sql.");
    return { ok: true };
  }
  if (before + need > limit) return stop(need, before);

  // The hidden dollar safeguard: a typical person never gets near it.
  const spent = await spentSince(db, since);
  if (spent !== null && spent >= budget) {
    return free
      ? blockedFree(need, limit)
      : {
          ok: false,
          status: 429,
          message: `You've reached this month's usage allowance for Docketr. It resets on ${prettyDay(nextMonthStart(now))}. You can still view, download and delete your documents.`,
        };
  }

  const { error } = await db.from("usage_events").insert(Array.from({ length: amount }, () => ({ kind })));
  if (error) {
    console.error("Usage log failed:", error.message);
    return { ok: true };
  }
  const after = await creditsUsed(db, since);
  if (after !== null && after > limit) return stop(need, limit); // lost a race with a parallel request
  return { ok: true };
}

// For display: credits used and left (this month for paying accounts, in total for the free trial).
// `resets` is empty for the free trial because it never resets. Null if the usage table isn't there yet.
export async function getUsage(
  db: SupabaseClient,
  now = new Date(),
  plan?: Plan,
): Promise<{ used: number; left: number; total: number; resets: string } | null> {
  const free = plan?.kind === "free";
  const total = free ? FREE_CREDITS : PLUS_CREDITS_PER_MONTH;
  const used = await creditsUsed(db, free ? EPOCH : monthStart(now));
  if (used === null) return null;
  const capped = Math.min(used, total);
  return { used: capped, left: total - capped, total, resets: free ? "" : prettyDay(nextMonthStart(now)) };
}
