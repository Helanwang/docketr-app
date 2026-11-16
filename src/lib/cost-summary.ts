// For the owner's Settings page: what uploads and questions really cost so far, from the cost log
// (supabase/update-17-costs.sql). Server-only.

import type { SupabaseClient } from "@supabase/supabase-js";

export type CostLine = { count: number; total: number };
export type CostSummary = Record<"upload" | "question" | "other", CostLine>;

// Null if the cost log table isn't there yet.
export async function costSummary(db: SupabaseClient, since?: Date): Promise<CostSummary | null> {
  let q = db.from("ai_costs").select("kind, cost_usd").limit(20000);
  if (since) q = q.gte("created_at", since.toISOString());
  const { data, error } = await q;
  if (error || !data) return null;
  const out: CostSummary = { upload: { count: 0, total: 0 }, question: { count: 0, total: 0 }, other: { count: 0, total: 0 } };
  for (const r of data) {
    const line = out[r.kind as keyof CostSummary];
    if (line) {
      line.count += 1;
      line.total += Number(r.cost_usd);
    }
  }
  return out;
}
