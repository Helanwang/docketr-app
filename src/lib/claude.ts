// The one place the app makes a Claude client. It looks at every answer's token counts and adds up
// the dollar cost, so each upload or question can be logged with its real cost (see recordCost).
// Server-only. How: the client's fetch is wrapped; when a request runs inside CostTally.run(), the
// usage in each response (plain JSON or a streamed answer) is priced and added to that tally.

import Anthropic from "@anthropic-ai/sdk";
import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import { costOf, type Usage } from "@/lib/cost";

const store = new AsyncLocalStorage<CostTally>();

export class CostTally {
  usd = 0;
  calls = 0;
  private pending: Promise<void>[] = [];
  // Run something; every Claude call it makes (through claudeClient) is added to this tally.
  run<T>(fn: () => Promise<T>): Promise<T> {
    return store.run(this, fn);
  }
  add(model: string | undefined, usage: Usage | undefined) {
    const usd = costOf(model, usage);
    if (usd > 0) {
      this.usd += usd;
      this.calls += 1;
    }
  }
  track(p: Promise<void>) {
    this.pending.push(p);
  }
  // Streamed answers are priced a moment after they finish: wait for those before reading `usd`.
  async settle() {
    await Promise.all(this.pending.splice(0).map((p) => p.catch(() => undefined)));
    return this;
  }
}

// Reads a streamed (server-sent events) answer and prices it.
async function priceStream(body: ReadableStream<Uint8Array>, tally: CostTally) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let model: string | undefined;
  const usage: Usage = {};
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      try {
        const ev = JSON.parse(line.slice(5));
        if (ev.type === "message_start") {
          model = ev.message?.model ?? model;
          Object.assign(usage, ev.message?.usage ?? {});
        } else if (ev.type === "message_delta" && ev.usage) {
          for (const [k, v] of Object.entries(ev.usage)) if (typeof v === "number") (usage as Record<string, number>)[k] = v;
        }
      } catch {
        /* not JSON: skip the line */
      }
    }
  }
  tally.add(model, usage);
}

const trackingFetch = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
  const res = await fetch(input, init);
  const tally = store.getStore();
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // Only message calls count. Batches are priced when their results are read.
  if (!tally || !res.ok || !/\/v1\/messages(\?|$)/.test(url)) return res;
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream") && res.body) {
    const [forCaller, forPricing] = res.body.tee();
    tally.track(priceStream(forPricing, tally));
    return new Response(forCaller, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
  const copy = res.clone();
  tally.track(
    copy
      .json()
      .then((j) => tally.add(j?.model, j?.usage))
      .catch(() => undefined),
  );
  return res;
};

export function claudeClient(): Anthropic {
  return new Anthropic({ fetch: trackingFetch as unknown as typeof fetch });
}

// Save one cost row. Never throws: a log problem must not break an upload or an answer.
export async function recordCost(db: SupabaseClient, kind: "upload" | "question" | "other", usd: number, calls = 1) {
  if (!(usd > 0)) return;
  const { error } = await db.from("ai_costs").insert({ kind, cost_usd: Number(usd.toFixed(5)), calls });
  if (error) console.error("Cost log failed (run supabase/update-17-costs.sql):", error.message);
}
