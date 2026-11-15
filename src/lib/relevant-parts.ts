// For long documents: before the main model reads anything, a cheap model (Haiku, about 1/40
// of Opus's price) skims the numbered lines and marks the ones that could answer the question.
// The main model then gets only those parts (plus a few lines around each), instead of every
// page. Short documents are sent whole. If the skim finds nothing in a document, that document
// is sent whole too, so a missed section never silently hides the answer. Server-only.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const SKIM_MODEL = "claude-haiku-5-5";
export const LONG_DOC_LINES = 60; // documents with more lines than this get skimmed
const CONTEXT = 3; // lines kept above and below each marked line
const MAX_KEPT = 120; // most lines kept from one document

const Marked = z.object({
  ranges: z
    .array(
      z.object({
        doc: z.number().int().describe("The document number"),
        from: z.number().int().describe("First line number of the relevant part"),
        to: z.number().int().describe("Last line number of the relevant part"),
      }),
    )
    .describe("Every part of the documents that could help answer the question."),
});

// lines[i] = the lines of document i. Returns, per document, the line numbers to keep (sorted),
// or null to send that document whole.
export async function relevantParts(
  client: Anthropic,
  docs: { title: string; lines: string[] }[],
  question: string,
): Promise<{ keep: (number[] | null)[]; usage: Anthropic.Beta.BetaUsage | null }> {
  const long = docs.map((d) => d.lines.length > LONG_DOC_LINES);
  if (!long.some(Boolean)) return { keep: docs.map(() => null), usage: null };

  const listing = docs
    .map((d, i) =>
      long[i] ? `=== Document ${i}: ${d.title} ===\n${d.lines.map((l, n) => `${n}: ${l}`).join("\n")}` : "",
    )
    .filter(Boolean)
    .join("\n\n");

  const response = await client.beta.messages.parse({
    model: SKIM_MODEL,
    max_tokens: 2000,
    output_config: { effort: "low", format: betaZodOutputFormat(Marked) },
    system: `You skim long documents and mark which line ranges could help answer a question, so that only those parts are read closely. Mark every part that could contain the answer or a fact it depends on (for a GPA question: the lines with GPA totals; for a deadline question: every line with a date someone must act by). When unsure, mark it: missing the right part is much worse than including an extra one. Keep ranges tight around the relevant lines.`,
    messages: [{ role: "user", content: `${listing}\n\nQuestion: ${question}` }],
  });

  const ranges = response.parsed_output?.ranges ?? null;
  const keep = docs.map((d, i) => {
    if (!long[i] || ranges === null) return null;
    const lines = new Set<number>();
    for (const r of ranges) {
      if (r.doc !== i) continue;
      const from = Math.max(0, Math.min(r.from, r.to) - CONTEXT);
      const to = Math.min(d.lines.length - 1, Math.max(r.from, r.to) + CONTEXT);
      for (let n = from; n <= to; n++) lines.add(n);
    }
    // Nothing marked in this document, or too much: send it whole rather than guess.
    if (lines.size === 0 || lines.size > MAX_KEPT) return null;
    return [...lines].sort((a, b) => a - b);
  });
  return { keep, usage: response.usage };
}
