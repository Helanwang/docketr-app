// Step 1 of answering a question: a small, cheap model looks at a short description of each
// saved document (title, type, summary, the details pulled out at upload) and picks the ones
// that could hold the answer. Step 2 (the Ask route) then sends only those full documents to
// the main model, which is where most of the cost was: every question used to send everything.
// Server-only.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const PICKER_MODEL = "claude-haiku-5-5";
const MAX_PICKED = 6;

type Detail = { kind: string; label: string; value: string };
export type PickableDoc = { title: string; document_type: string; summary: string; details: Detail[] | null };

const Picked = z.object({
  documents: z
    .array(z.number().int())
    .describe("Numbers of the documents that could contain the answer, most likely first. Empty only if none could."),
});

// One short card per document, so the picker reads a few hundred words instead of every page.
function card(d: PickableDoc, i: number) {
  const facts = (d.details ?? [])
    .slice(0, 25)
    .map((x) => `${x.label}: ${x.value}`.slice(0, 120))
    .join("; ");
  return `[${i}] ${d.title} (${d.document_type})\n${d.summary}\nIncludes: ${facts}`.slice(0, 2500);
}

export async function pickDocs(
  client: Anthropic,
  docs: PickableDoc[],
  question: string,
): Promise<{ picked: number[]; usage: Anthropic.Beta.BetaUsage }> {
  const response = await client.beta.messages.parse({
    model: PICKER_MODEL,
    max_tokens: 2000,
    output_config: { effort: "low", format: betaZodOutputFormat(Picked) },
    system: `You choose which of a person's saved documents to open to answer their question. You see a short card for each document, not its full text. Pick every document that could reasonably contain the answer, most likely first, at most ${MAX_PICKED}. When unsure whether a document is relevant, include it: missing the right document is much worse than opening an extra one. Questions about deadlines, "what do I need to do", or anything spanning several papers can need several documents. Return an empty list only when no document could possibly contain the answer.`,
    messages: [
      {
        role: "user",
        content: `Documents:\n\n${docs.map(card).join("\n\n")}\n\nQuestion: ${question}`,
      },
    ],
  });
  const raw = response.parsed_output?.documents ?? null;
  // If the picker fails to answer, fall back to sending everything rather than guessing.
  const picked = raw === null ? docs.map((_, i) => i) : raw;
  const valid = [...new Set(picked)].filter((i) => i >= 0 && i < docs.length).slice(0, MAX_PICKED);
  return { picked: valid, usage: response.usage };
}
