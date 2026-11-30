// Answers a question with Gemma 4 31B on Docketr's Runpod serverless endpoint (Helan, 2026-11-24),
// so questions cost a fraction of a cent instead of a few cents on Claude.
// Only used when ASK_ENGINE=gemma. /api/ask falls back to Claude whenever this returns null
// (endpoint slow or cold, broken reply, or a fact it can't back with a real document line).
//
// Gemma has no built-in citations, so it is asked for JSON: each fact plus the exact line it came
// from. A quote only counts if that line really is in the documents we sent.

const ENDPOINT = process.env.RUNPOD_GEMMA_ENDPOINT || "cyusxqpo6lv1n9";
const MODEL = "google/gemma-4-31B-it-qat-w4a16-ct";
const TIMEOUT_MS = 25_000; // a warm answer takes 1–15 s; longer means it is still loading, so Claude answers instead

export const gemmaAskOn = () => process.env.ASK_ENGINE === "gemma" && Boolean(process.env.RUNPOD_API_KEY);

type SentDoc = { id: string; title: string; lines: string[] };
export type GemmaPart = { text: string; sources: { doc_id: string; title: string; quote: string }[] };

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// The document line Gemma quoted, if it really exists (exact, or one contains the other).
function findLine(doc: SentDoc | undefined, quote: string): string | null {
  if (!doc || !quote) return null;
  const q = squash(quote);
  if (q.length < 3) return null;
  for (const line of doc.lines) {
    const l = squash(line);
    if (l && (l === q || l.includes(q) || (q.includes(l) && l.length >= 8))) return line;
  }
  return null;
}

const auth = () => ({ Authorization: `Bearer ${process.env.RUNPOD_API_KEY}` });

// Is a Gemma worker up? (Runpod's /health: "running" or "ready" workers have the model loaded
// or are loading it; the request timeout below covers one that is still loading.)
async function gemmaAwake(): Promise<boolean> {
  try {
    const res = await fetch(`https://api.runpod.ai/v2/${ENDPOINT}/health`, { headers: auth(), signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    const h = (await res.json()) as { workers?: { running?: number; ready?: number } };
    return (h.workers?.running ?? 0) + (h.workers?.ready ?? 0) > 0;
  } catch {
    return false;
  }
}

// Queue a one-word job so a worker starts loading Gemma now.
async function wakeGemma() {
  try {
    await fetch(`https://api.runpod.ai/v2/${ENDPOINT}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth() },
      body: JSON.stringify({ input: { messages: [{ role: "user", content: "OK" }], sampling_params: { max_tokens: 1 } } }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    /* best effort */
  }
}

export async function gemmaAnswer(system: string, docs: SentDoc[], question: string): Promise<{ parts: GemmaPart[]; seconds: number } | null> {
  const numbered = docs.map((d, i) => `=== DOCUMENT ${i + 1}: ${d.title} ===\n${d.lines.join("\n")}`).join("\n\n");
  const format = `\n\nReply with JSON only, no other text, in this shape:
{"parts":[{"text":"one sentence or one \\"- \\" bullet of the answer","doc":1,"quote":"the exact line copied word for word from that document that states this fact"}]}
Put each fact in its own part. "doc" is the DOCUMENT number. Copy "quote" exactly from one line of that document. If the documents don't contain the answer, reply {"parts":[{"text":"I couldn't find that in your saved documents.","doc":0,"quote":""}]}.`;

  // A cold endpoint takes about 2–5 minutes to load Gemma, far too long to make someone wait.
  // If no worker is up, Claude answers right away, and a tiny request wakes Gemma for the next question.
  if (!(await gemmaAwake())) {
    void wakeGemma();
    console.info("Gemma is asleep; Claude answers this one and Gemma is waking up.");
    return null;
  }

  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.runpod.ai/v2/${ENDPOINT}/openai/v1/chat/completions`, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", ...auth() },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        max_tokens: 1500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system + format },
          { role: "user", content: `${numbered}\n\nQuestion: ${question}` },
        ],
      }),
    });
    if (!res.ok) {
      console.error(`Gemma answer: Runpod ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = (data.choices?.[0]?.message?.content ?? "").replace(/^```(json)?\s*|\s*```$/g, "");
    const parsed = JSON.parse(raw) as { parts?: { text?: string; doc?: number; quote?: string }[] };
    if (!Array.isArray(parsed.parts) || parsed.parts.length === 0) return null;
    const parts: GemmaPart[] = parsed.parts
      .filter((p) => typeof p.text === "string" && p.text.trim())
      .map((p) => {
        const doc = docs[(p.doc ?? 0) - 1];
        const line = findLine(doc, p.quote ?? "");
        return { text: p.text!.trim(), sources: line && doc ? [{ doc_id: doc.id, title: doc.title, quote: line }] : [] };
      });
    return parts.length ? { parts, seconds: (Date.now() - t0) / 1000 } : null;
  } catch (e) {
    console.error("Gemma answer failed:", e instanceof Error ? e.name + " " + e.message : e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
