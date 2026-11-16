// What a Claude call costs, in dollars, from the token counts the API sends back with every answer.
// Prices are per million tokens (Anthropic's price list, checked 2026-11-03). Unknown models are
// priced like the most expensive known one, so a cost is never under-counted.

export type Usage = {
  input_tokens?: number | null;
  output_tokens?: number | null; // includes thinking tokens: they bill as output
  cache_creation_input_tokens?: number | null; // billed at 1.25x input (5-minute cache)
  cache_read_input_tokens?: number | null; // billed at 0.1x input
};

type Price = { in: number; out: number };
const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-opus-5": { in: 5, out: 25 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-sonnet-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
};
const MOST_EXPENSIVE: Price = { in: 5, out: 25 };

export function priceFor(model: string | undefined | null, promptTokens: number): Price {
  const p = (model && PRICES[model]) || MOST_EXPENSIVE;
  // Haiku 5.5 charges more for prompts over 100K tokens ($0.50 / $2.50).
  if (model === "claude-haiku-5-5" && promptTokens > 100_000) return { in: 0.5, out: 2.5 };
  return p;
}

// Dollars for one response. `batch` = half price (the Message Batches API).
export function costOf(model: string | undefined | null, usage: Usage | undefined | null, opts: { batch?: boolean } = {}): number {
  if (!usage) return 0;
  const input = usage.input_tokens ?? 0;
  const write = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const out = usage.output_tokens ?? 0;
  const p = priceFor(model, input + write + read);
  const usd = (input * p.in + write * p.in * 1.25 + read * p.in * 0.1 + out * p.out) / 1_000_000;
  return opts.batch ? usd / 2 : usd;
}
