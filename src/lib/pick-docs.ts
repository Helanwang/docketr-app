// Step 1 of answering a question ("triage"), done by a small, cheap model.
// It sees a short card per saved document: title, type, summary, and every detail pulled out
// at upload (dates, amounts, IDs, names), each with a number like d2.5. Then either:
//   - quick answer: the question asks for a specific fact that a saved detail states directly.
//     It writes the one-line answer and names the detail numbers; the Ask route attaches those
//     details' exact source lines (saved at upload), so no expensive model runs at all; or
//   - open documents: it picks the documents that could hold the answer, and the Ask route
//     sends only those full documents to the main model (Opus).
// Server-only.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const TRIAGE_MODEL = "claude-haiku-5-5";
const MAX_PICKED = 6;
const MAX_DETAILS_PER_DOC = 40;

type Detail = { kind: string; label: string; value: string; source_line?: string };
export type PickableDoc = { title: string; document_type: string; summary: string; details: Detail[] | null };

const Triage = z.object({
  quick_answer: z
    .array(
      z.object({
        text: z.string().describe("A piece of the answer sentence, in plain everyday wording."),
        detail_ids: z.array(z.string()).describe("The detail numbers (like d2.5) that state the fact in this piece. Empty for connecting words."),
      }),
    )
    .describe("Only when saved details directly answer the question; otherwise an empty list."),
  documents: z
    .array(z.number().int())
    .describe("When not answering quickly: numbers of the documents that could contain the answer, most likely first. Empty only if none could."),
  topic_missing: z
    .boolean()
    .describe("True only when no card mentions the question's topic at all (for example, a question about a deposit when no lease, receipt or deposit appears anywhere)."),
});

// One card per document: summary plus every saved detail with its number.
function card(d: PickableDoc, i: number) {
  const facts = (d.details ?? [])
    .slice(0, MAX_DETAILS_PER_DOC)
    .map((x, k) => `  d${i}.${k} ${x.label}: ${x.value}`.slice(0, 180))
    .join("\n");
  return `[${i}] ${d.title} (${d.document_type})\n${d.summary}\nSaved details:\n${facts}`;
}

export type QuickPart = { text: string; sources: { docIndex: number; detailIndex: number }[] };
export type TriageResult = {
  quick: QuickPart[] | null; // set when answered from saved details
  picked: number[]; // documents to open otherwise
  topicMissing: boolean; // triage thinks no document is about this topic (double-checked by the Ask route)
  usage: Anthropic.Beta.BetaUsage;
};

export async function triage(client: Anthropic, docs: PickableDoc[], question: string): Promise<TriageResult> {
  const response = await client.beta.messages.parse({
    model: TRIAGE_MODEL,
    max_tokens: 3000,
    output_config: { effort: "low", format: betaZodOutputFormat(Triage) },
    system: `You help answer questions about one person's saved documents. You see a card for each document with its summary and the details saved from it, each with a number like d2.5. You do not see the full documents.

Choose ONE of two moves:

1. Quick answer: ONLY when the question asks for one or two specific facts (a date, deadline, amount, ID number, name, address) and a saved detail states that fact directly and unambiguously. Write the answer as a short, natural sentence in normal capitalization, for example "Your Nevada interim card expired on February 9, 2026." or "Your UC Berkeley student ID is 3039758958." Split it into pieces so that each fact is its own piece with the detail number(s) that state it, and connecting words are pieces with no detail numbers. Answer only what was asked, no extra facts or advice. Never quick-answer questions that ask for a list ("which", "what are all"), a summary, a comparison, "what do I need to do", anything about what is missing, or anything the saved details only partly cover; and never when you are unsure. Leave documents empty.

Also set topic_missing to true only when no card mentions the question's topic in any way; when unsure, set it to false.

2. Open documents: otherwise, leave quick_answer empty and pick every document that could reasonably contain the answer, most likely first, at most ${MAX_PICKED}. When unsure whether a document is relevant, include it: missing the right document is much worse than opening an extra one. Return no documents only when none could possibly contain the answer.

Today's date is ${new Date().toISOString().slice(0, 10)}.`,
    messages: [
      {
        role: "user",
        content: [
          // The cards don't change between questions, so they can be reused (prompt caching);
          // the question comes after them so it doesn't break the reuse.
          { type: "text", text: `Documents:\n\n${docs.map(card).join("\n\n")}`, cache_control: { type: "ephemeral" } },
          { type: "text", text: `Question: ${question}` },
        ],
      },
    ],
  });

  const out = response.parsed_output;
  // If the triage step fails to answer, open every document rather than guessing.
  if (!out) return { quick: null, picked: docs.map((_, i) => i).slice(0, MAX_PICKED), topicMissing: false, usage: response.usage };

  // A quick answer counts only if every fact piece points at real saved details that have a
  // source line (so the answer can show exactly where it came from); otherwise open documents.
  if (out.quick_answer.length > 0) {
    const parts: QuickPart[] = [];
    let ok = true;
    let factCount = 0;
    for (const p of out.quick_answer) {
      const sources = p.detail_ids.flatMap((id) => {
        const m = /^d(\d+)\.(\d+)$/.exec(id.trim());
        if (!m) return [];
        const docIndex = Number(m[1]);
        const detailIndex = Number(m[2]);
        const detail = docs[docIndex]?.details?.[detailIndex];
        return detail?.source_line ? [{ docIndex, detailIndex }] : [];
      });
      if (p.detail_ids.length > 0 && sources.length === 0) ok = false;
      if (sources.length) factCount++;
      parts.push({ text: p.text, sources });
    }
    if (ok && factCount > 0) return { quick: parts, picked: [], topicMissing: false, usage: response.usage };
    // The quick answer didn't hold up and no documents were picked: open them all instead.
    if (out.documents.length === 0) {
      return { quick: null, picked: docs.map((_, i) => i).slice(0, MAX_PICKED), topicMissing: false, usage: response.usage };
    }
  }

  const valid = [...new Set(out.documents)].filter((i) => i >= 0 && i < docs.length).slice(0, MAX_PICKED);
  return { quick: null, picked: valid, topicMissing: out.topic_missing, usage: response.usage };
}
