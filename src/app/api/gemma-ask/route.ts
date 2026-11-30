// TEST ONLY (local machine): compare Gemma (Runpod serverless by default, or Ollama on this Mac) with Claude on real questions.
// GET  /api/gemma-ask            -> the signed-in person's recent saved questions with Claude's saved answers
// POST /api/gemma-ask {question} -> Gemma's answer from all the person's document texts, plus seconds taken
// Sends the person's document text to Gemma (body.backend: "runpod" default, or "local"). Off in production.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { askGemma, type GemmaBackend } from "@/lib/gemma";

export const runtime = "nodejs";
export const maxDuration = 600;

const MAX_CHARS = 100_000; // about 25K tokens of documents: fits the Runpod endpoint's 32K window with room to answer

type AnswerPart = { text?: string };

export async function GET() {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Off" }, { status: 404 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { data } = await supabase.from("questions").select("question, answer, created_at").order("created_at", { ascending: false }).limit(60);
  const seen = new Set<string>();
  const out = [];
  for (const q of data ?? []) {
    const key = q.question.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const parts = Array.isArray(q.answer) ? (q.answer as AnswerPart[]) : [];
    out.push({ question: q.question, claude: parts.map((p) => p.text ?? "").join(" ").trim(), at: q.created_at });
  }
  return NextResponse.json({ questions: out });
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Off" }, { status: 404 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { question, backend } = (await req.json()) as { question?: string; backend?: GemmaBackend };
  if (!question) return NextResponse.json({ error: "No question" }, { status: 400 });

  const { data: docs } = await supabase.from("documents").select("title, display_name, full_text, created_at").order("created_at", { ascending: false });
  let context = "";
  for (const d of docs ?? []) {
    const block = `\n\n=== DOCUMENT: ${d.display_name || d.title} ===\n${d.full_text ?? ""}`;
    if (context.length + block.length > MAX_CHARS) break;
    context += block;
  }

  const t0 = Date.now();
  let r;
  try {
    r = await askGemma(backend === "local" ? "local" : "runpod", [
      {
        role: "system",
        content:
          "You answer questions about the user's own saved documents. Use only the documents below. Quote exact amounts, dates and IDs. Name the document each fact comes from. If the answer isn't in the documents, say so. Be brief." +
          context,
      },
      { role: "user", content: question },
    ], 800);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
  return NextResponse.json({
    answer: r.text,
    model: r.model,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    promptTokens: r.promptTokens,
    docsIncluded: context.split("=== DOCUMENT:").length - 1,
    docsTotal: docs?.length ?? 0,
  });
}
