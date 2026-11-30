// POST /api/ask  { question }
// Answers a question from the signed-in user's own documents only.
// Claude's "citations" feature returns the exact passage each part of the answer came from.

import Anthropic from "@anthropic-ai/sdk";
import { logError } from "@/lib/errors";
import { NextResponse } from "next/server";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { triage, type PickableDoc } from "@/lib/pick-docs";
import { relevantParts } from "@/lib/relevant-parts";
import { getPlan } from "@/lib/plan";
import { takeQuota } from "@/lib/usage";
import { LEAK, dropLeaks, quoteFromLines } from "@/lib/ask-clean";
import { CostTally, claudeClient, recordCost } from "@/lib/claude";
import { gemmaAnswer, gemmaAskOn } from "@/lib/gemma-answer";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_DOCS = 40; // newest first; plenty for testing
const TEST_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]; // local model comparisons only

// Cut a document into short chunks (one per line, long lines split at ~240 characters)
// so that each citation is a tight quote, not a whole paragraph.
function toChunks(text: string): string[] {
  const chunks: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    let rest = line.trim();
    while (rest.length > 240) {
      let cut = rest.lastIndexOf(" ", 240);
      if (cut < 120) cut = 240;
      chunks.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks.length ? chunks : [text];
}

type DetailRow = { kind: string; label: string; value: string; source_line: string };

// Words too common to show that a quote backs up a sentence.
const COMMON = new Set(
  "the and for are was were you your yours this that with from have has had not but all any can will its our out who what when where which how per via into onto than then them they their there here about after before over under more most some such only also just".split(
    " ",
  ),
);

// The meaningful words and numbers in a piece of text: words of 3+ letters (minus common ones)
// and any number with 2+ digits (dates, amounts, IDs), with punctuation stripped.
function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9$]+/)) {
    const w = raw.replace(/^\$/, "");
    if (/^\d{2,}$/.test(w) || (w.length >= 3 && /[a-z]/.test(w) && !COMMON.has(w))) out.add(w);
  }
  return out;
}

// Amounts, dates and IDs in a piece of text, each as one or more ways it could be written in a
// document (commas, $ and spaces removed; lowercase). A bare year isn't used (too many lines have
// one), but an amount like $2,000 is. Written-out dates ("December 15, 2025") also match
// 12/15/2025 and 12/15/25.
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
function numberTokens(text: string): string[][] {
  const out: string[][] = [];
  for (const m of text.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})/gi)) {
    const mm = String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, "0");
    const dd = m[2].padStart(2, "0");
    out.push([squashText(m[0]), `${mm}/${dd}/${m[3]}`, `${mm}/${dd}/${m[3].slice(2)}`, `${Number(mm)}/${Number(dd)}/${m[3]}`]);
  }
  const withoutWrittenDates = text.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}/gi, " ");
  for (const raw of withoutWrittenDates.match(/\$?\d[\d,./-]*\d/g) ?? []) {
    const t = raw.replace(/[$,]/g, "").replace(/\.00$/, "");
    if (t.replace(/\D/g, "").length < 3) continue;
    if (!raw.startsWith("$") && /^(19|20)\d\d$/.test(t)) continue; // a bare year matches too many lines
    out.push([t]);
  }
  return out;
}
const squashText = (s: string) => s.replace(/[\s,$]/g, "").toLowerCase();

// Backup when Claude leaves a number without a source: find the document line that contains
// that exact number. Returns at most one line per number.
// When several lines contain the same number (two different $2,000 items), the line sharing the
// most words with the surrounding answer text wins ("Berkeley Loan - Summer: $2,000").
function findSourcesForNumbers(
  text: string,
  context: string,
  docs: { id: string; title: string; lines: string[] }[],
): { doc_id: string; title: string; quote: string }[] {
  const near = keywords(context);
  const out: { doc_id: string; title: string; quote: string }[] = [];
  for (const variants of numberTokens(text)) {
    let best: { doc_id: string; title: string; quote: string; score: number } | null = null;
    for (const d of docs) {
      for (const line of d.lines) {
        if (!variants.some((v) => squashText(line).includes(v))) continue;
        let score = 0;
        for (const w of keywords(line)) if (near.has(w)) score++;
        if (!best || score > best.score) best = { doc_id: d.id, title: d.title, quote: line, score };
      }
    }
    if (best && !out.some((o) => o.quote === best!.quote)) out.push({ doc_id: best.doc_id, title: best.title, quote: best.quote });
  }
  return out;
}

// Words that don't say what a question is about.
const QUESTION_WORDS = new Set(
  "what when where which who whom whose how much many does did have has had was were are can could should would will my mine our your yours me tell show find give list any all there their document documents paper papers file files saved say says said due date amount number".split(" "),
);

// The free word search behind a "not found" answer: does any of the question's topic words
// (or a close form of it: deposit/deposits) appear anywhere in the person's documents?
// True if found, or if the question has no clear topic word (then don't shortcut).
function topicAppears(question: string, docs: { title?: string; summary?: string; full_text?: string | null; details?: unknown }[]): boolean {
  const words = [...keywords(question)].filter((w) => !QUESTION_WORDS.has(w) && !/^\d+$/.test(w));
  if (words.length === 0) return true;
  const haystack = docs
    .map((d) => `${d.title ?? ""} ${d.summary ?? ""} ${d.full_text ?? ""} ${JSON.stringify(d.details ?? "")}`)
    .join(" ")
    .toLowerCase();
  return words.some((w) => {
    const stem = w.replace(/(ies|es|s|ed|ing)$/, "");
    return haystack.includes(stem.length >= 4 ? stem : w);
  });
}

function sharesKeyword(answerText: string, quote: string): boolean {
  const a = keywords(answerText);
  for (const w of keywords(quote)) if (a.has(w)) return true;
  return false;
}

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

type Emit = (event: Record<string, unknown>) => void;

// POST /api/ask  { question, stream? }
// Without `stream`: one JSON reply (parts) when the answer is ready.
// With `stream: true`: a stream of lines, one JSON event per line, so the chat can show the
// answer as it's written: {type:"status",step} while working, {type:"text",delta} as the
// main model writes, then {type:"final",status,data} with the checked answer and its sources.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body?.stream) return handleAsk(body);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit: Emit = (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        const res = await handleAsk(body, emit);
        emit({ type: "final", status: res.status, data: await res.json() });
      } catch {
        emit({ type: "final", status: 500, data: { error: "Something went wrong." } });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

// Runs one question and logs what it really cost (every Claude call it made, added up).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleAsk(body: any, emit?: Emit) {
  const tally = new CostTally();
  const res = await tally.run(() => handleAskInner(body, emit));
  await tally.settle();
  if (tally.usd > 0) await recordCost(await createClient(), "question", tally.usd, tally.calls);
  return res;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleAskInner(body: any, emit?: Emit) {
  if (!process.env.ANTHROPIC_API_KEY) return fail("No Claude API key. See README.md.", 500);
  if (!supabaseConfigured) return fail("Supabase isn't connected yet. See README.md.", 500);

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please sign in first.", 401);
  // Failures after sign-in go into the error log for the daily summary (lib/errors.ts).
  const failLog = async (message: string, status: number) => { await logError(supabase, "question", message, status, undefined); return fail(message, status); };

  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question) return failLog("Type a question first.", 400);
  if (question.length > 1000) return failLog("Keep the question under 1,000 characters.", 400);

  // RLS guarantees this only returns the signed-in user's own documents.
  const { data: docs, error } = await supabase
    .from("documents")
    .select("id, title, document_type, summary, details, full_text, created_at")
    .order("created_at", { ascending: false })
    .limit(MAX_DOCS);
  if (error) return failLog("Couldn't load your documents.", 500);
  if (!docs || docs.length === 0) return failLog("You haven't saved any documents yet. Upload one first.", 400);

  // A plan is needed, and the monthly question limit applies (checked before any Claude call).
  const quota = await takeQuota(supabase, await getPlan(auth.user), "question");
  if (!quota.ok) return failLog(quota.message, quota.status);

  const client = claudeClient();
  try {
    const isTest = process.env.NODE_ENV !== "production" && TEST_MODELS.includes(body?.test_model);

    // Step 1 (triage, cheap model; see lib/pick-docs.ts): answer straight from saved details
    // when one plainly states the answer, otherwise pick which documents to open.
    const { quick, picked, topicMissing, usage: pickUsage } = await triage(client, docs as PickableDoc[], question);

    // Cheap "not found": the triage step says no document is about this topic AND a free word
    // search finds none of the question's topic words anywhere in the documents.
    if (!quick && topicMissing && !topicAppears(question, docs)) {
      const parts = [{ text: "I couldn't find that in your saved documents.", sources: [] }];
      if (isTest) return NextResponse.json({ parts, notFoundShortcut: true, pickUsage });
      const { error: saveError } = await supabase.from("questions").insert({ question, answer: parts });
      if (saveError) console.error("History save failed:", saveError.message);
      return NextResponse.json({ parts });
    }

    // Quick answer: sources are the exact lines saved at upload, so no expensive model runs.
    // Same safety filter as full answers: each source must share a real word or number with the
    // piece it backs up. If any fact loses all its sources, the quick answer isn't trustworthy,
    // so the question goes to the main model with every document instead.
    let quickFailed = false;
    if (quick) {
      const parts = quick.map((p) => ({
        text: p.text,
        isFact: p.sources.length > 0,
        sources: p.sources.flatMap(({ docIndex, detailIndex }) => {
          const d = docs[docIndex];
          const detail = (d.details as DetailRow[])[detailIndex];
          if (!detail?.source_line || !sharesKeyword(p.text, detail.source_line)) return [];
          return [{ doc_id: d.id, title: d.title, quote: detail.source_line }];
        }),
      }));
      if (parts.every((p) => !p.isFact || p.sources.length > 0)) {
        const clean = parts.map(({ text, sources }) => ({ text, sources }));
        if (isTest) return NextResponse.json({ parts: clean, quick: true, pickUsage });
        const { error: saveError } = await supabase.from("questions").insert({ question, answer: clean });
        if (saveError) console.error("History save failed:", saveError.message);
        return NextResponse.json({ parts: clean });
      }
      quickFailed = true;
    }

    const chosen = (quickFailed ? docs.map((_, i) => i).slice(0, 6) : picked).map((i) => docs[i]);
    emit?.({ type: "status", step: 1, docs: chosen.length });

    // Nothing could contain the answer: say so without paying for the main model.
    if (chosen.length === 0) {
      const parts = [{ text: "I couldn't find that in your saved documents.", sources: [] }];
      if (isTest) {
        return NextResponse.json({ parts, picked: [], pickUsage });
      }
      const { error: saveError } = await supabase.from("questions").insert({ question, answer: parts });
      if (saveError) console.error("History save failed:", saveError.message);
      return NextResponse.json({ parts });
    }

    // Step 2: the text of only the chosen documents, one short line per chunk. Older uploads
    // have no full text, so for those we fall back to the lines we extracted earlier.
    const docLines = chosen.map((d) => ({
      title: d.title as string,
      lines: toChunks(
        d.full_text || [d.title, d.summary, ...(d.details as DetailRow[]).map((x) => x.source_line)].join("\n"),
      ),
    }));
    // Step 2b: long documents get skimmed by the cheap model, and only the relevant parts
    // (plus a few lines around each) go to the main model. See lib/relevant-parts.ts.
    const { keep, usage: skimUsage } = await relevantParts(client, docLines, question);
    const blocks: Anthropic.Beta.BetaContentBlockParam[] = docLines.map((d, i) => {
      const lines = keep[i] ? keep[i]!.map((n) => d.lines[n]) : d.lines;
      return {
        type: "document",
        source: { type: "content", content: lines.map((t) => ({ type: "text" as const, text: t })) },
        title: d.title,
        citations: { enabled: true },
      };
    });
    blocks.push({ type: "text", text: question });

    // Test-only: on a local machine (never the live site) a request can pick the model and
    // skip History, to compare answer quality and cost between models.
    const testModel =
      process.env.NODE_ENV !== "production" && TEST_MODELS.includes(body?.test_model) ? (body.test_model as string) : null;
    // Sonnet answers first (about half Opus's price, tested 2026-11-14); Opus is the backup when
    // Sonnet's answer has no sources or leaks its own working text (see below).
    const primaryModel = testModel ?? "claude-sonnet-5-5";
    const BACKUP_MODEL = "claude-opus-5-5";
    // Server-side fallback on a refusal exists for Opus/Sonnet; Haiku has none.
    const fallbackFor = (m: string) =>
      m.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
    const SYSTEM = `You answer questions about one person's saved personal documents (leases, bills, receipts, letters, warranties). Answer only from the documents provided. Keep answers very short and easy to scan: start with a one-line direct answer, with no preamble, no restating the question, and no extra background. Answer only what was asked: don't add related facts the question didn't ask for. If the question genuinely needs more than one fact, put each fact on its own line as a short bullet ("- "), one fact per line. Only add a line if the person must act on something time-sensitive. Use plain words.

Sources: back each fact with the exact line from the document that states that fact's value (for "which college am I in", the line naming the school and college; for "how much was my deposit", the line with the amount). Never cite a page title, header, timestamp, label, or nearby line in place of the line that actually contains the answer. The direct answer on the first line must always have its own source attached to that sentence itself. Every separate fact or value in the answer needs its own source, even inside one sentence: "You're at UC Berkeley, in the College of Letters & Science" states two facts (the school and the college), so cite the line naming the school right after "UC Berkeley" and the line naming the college right after "College of Letters & Science". Never leave a name, date, amount, or number in the answer without a source. Never repeat the answer as a second list of raw document lines just to attach sources; if the question has one answer, the whole reply is that one cited sentence. Don't say where the information came from in the answer text (no "this is based on your..."); the sources already show that. Write the answer as a natural sentence in normal capitalization (for example "You're at UC Berkeley, in the College of Letters & Science."), not by pasting the document's raw wording, labels, or ALL-CAPS text into the sentence. If the documents don't contain the answer, say so clearly and don't guess. When a date is relative (like "within 30 days"), say what it is relative to. Today's date is ${new Date().toISOString().slice(0, 10)}.`;

    // One answer from the main model, turned into pieces of text with the passages they came from.
    // Safety filter: a source must share at least one real word or number with the text it's
    // attached to. That drops "random" quotes (a header or a nearby line) that don't show the answer.
    const answerOnce = async (model: string, reminder?: string, live?: Emit) => {
      const params = {
        model,
        max_tokens: 4000,
        ...fallbackFor(model),
        output_config: { effort: "medium" as const },
        // The instructions are identical for every question, so Claude can reuse its reading of
        // them for a few minutes at about 1/20 of the price (prompt caching). The documents differ
        // per question, so they aren't marked: marking costs 25% extra on first use.
        system: [{ type: "text" as const, text: SYSTEM, cache_control: { type: "ephemeral" as const } }],
        messages: [
          { role: "user" as const, content: blocks },
          ...(reminder ? [{ role: "system" as const, content: reminder }] : []),
        ],
      };
      // Live: send the text to the chat as it's written; the finished message is the same.
      let response: Anthropic.Beta.BetaMessage;
      if (live) {
        const s = client.beta.messages.stream(params);
        s.on("text", (delta) => live({ type: "text", delta }));
        response = await s.finalMessage();
      } else {
        response = await client.beta.messages.create(params);
      }
      const parts = response.content.flatMap((block) => {
        if (block.type !== "text") return [];
        const sources = (block.citations ?? []).flatMap((c) => {
          if (c.type !== "char_location" && c.type !== "content_block_location") return [];
          const doc = chosen[c.document_index];
          // The documents are sent one line per block and the API glues cited blocks together with no
          // space, so the quote is rebuilt from the lines it spans (see lib/ask-clean.ts).
          const sent = keep[c.document_index] ? keep[c.document_index]!.map((n) => docLines[c.document_index].lines[n]) : docLines[c.document_index]?.lines;
          const quote = c.type === "content_block_location" ? quoteFromLines(sent, c.start_block_index, c.end_block_index, c.cited_text) : c.cited_text;
          if (!doc || !sharesKeyword(block.text, quote)) return [];
          return [{ doc_id: doc.id, title: doc.title, quote }];
        });
        return [{ text: block.text, sources }];
      });
      // Test-only view of every citation before the safety filter, to debug missing sources.
      const raw = response.content.flatMap((b) =>
        b.type === "text" ? [{ text: b.text, cited: (b.citations ?? []).map((c) => ("cited_text" in c ? c.cited_text : "")) }] : [],
      );
      return { response, parts, raw };
    };

    emit?.({ type: "status", step: 2 });

    // Gemma first, when switched on (ASK_ENGINE=gemma; see lib/gemma-answer.ts). Its answer is used
    // only if it passes the same checks as Claude's: every amount, date or ID has a real document
    // line behind it, at least one fact is sourced (unless it says "not found"), and no working text
    // leaks. Anything else (slow or cold endpoint, broken reply) falls through to Claude below.
    if (gemmaAskOn() && !testModel) {
      const sent = docLines.map((d, i) => ({ id: chosen[i].id as string, title: d.title, lines: keep[i] ? keep[i]!.map((n) => d.lines[n]) : d.lines }));
      const g = await gemmaAnswer(SYSTEM, sent, question);
      if (g) {
        const gp = g.parts.map((p, i, all) =>
          p.sources.length > 0 || numberTokens(p.text).length === 0 ? p : { ...p, sources: findSourcesForNumbers(p.text, `${all[i - 1]?.text ?? ""} ${p.text}`, sent) },
        );
        // A "not found" from Gemma isn't trusted here: the cheap step already found documents about
        // this topic, so Claude takes a look instead (Gemma missed an expiry date this way in testing).
        const notFound = gp.some((p) => /couldn.t find|do(es)? not (contain|mention)/i.test(p.text));
        const ok =
          !notFound &&
          !LEAK.test(gp.map((p) => p.text).join(" ")) &&
          gp.every((p) => p.sources.length > 0 || numberTokens(p.text).length === 0) &&
          gp.some((p) => p.sources.length > 0);
        if (ok) {
          console.info(`Ask answered by Gemma in ${g.seconds.toFixed(1)}s`);
          const { error: saveError } = await supabase.from("questions").insert({ question, answer: gp });
          if (saveError) console.error("History save failed:", saveError.message);
          return NextResponse.json({ parts: gp, engine: "gemma" });
        }
        console.info("Gemma's answer failed the source checks; Claude answers instead.");
      }
    }

    let { response, parts, raw } = await answerOnce(primaryModel, undefined, emit);
    emit?.({ type: "status", step: 4 }); // writing done; now checking and attaching sources
    const firstUsage = response.usage;
    if (response.stop_reason === "refusal") return failLog("Claude declined to answer that.", 400);

    // Free backup sources: any piece with an amount, date or ID but no source gets the document
    // line that contains that exact number (Claude occasionally skips citations).
    const sentLines = docLines.map((d, i) => ({
      id: chosen[i].id as string,
      title: d.title,
      lines: keep[i] ? keep[i]!.map((n) => d.lines[n]) : d.lines,
    }));
    let backfilled = 0;
    const fillSources = (list: typeof parts) =>
      list.map((p, i, all) => {
        if (p.sources.length > 0 || numberTokens(p.text).length === 0) return p;
        const context = `${all[i - 1]?.text ?? ""} ${p.text}`; // e.g. "- Berkeley Loan (Summer): " + "$2,000"
        const found = findSourcesForNumbers(p.text, context, sentLines);
        backfilled += found.length;
        return found.length ? { ...p, sources: found } : p;
      });
    // (Test-only: `test_strip_sources` removes Claude's sources first, to check the free backup.)
    if (testModel && body?.test_strip_sources === true) parts = parts.map((p) => ({ ...p, sources: [] }));
    parts = fillSources(parts);

    // Paid backup: re-ask Opus once, but only when it matters:
    // (a) an amount, date or ID is still without a source after the free backup, or
    // (b) the answer leaks the model's own working text ("Let me restate this…").
    // Simple answers without such numbers ("You're taking 5 classes") are fine without a source.
    let retried = false;
    let backupUsage: typeof firstUsage | null = null;
    const unsourcedNumbers = (list: typeof parts) => list.some((p) => p.sources.length === 0 && numberTokens(p.text).length > 0);
    const leaked = LEAK.test(parts.map((p) => p.text).join(" "));
    // (Test-only: `test_force_retry` forces the paid backup, to check it.)
    const forced = Boolean(testModel) && body?.test_force_retry === true;
    if (unsourcedNumbers(parts) || leaked || forced) {
      retried = true;
      emit?.({ type: "status", step: 3, backup: true });
      const second = await answerOnce(
        BACKUP_MODEL,
        leaked ? undefined : "Your previous answer left some amounts, dates or ID numbers without sources. Answer again, and attach a citation from the documents to every fact.",
      );
      backupUsage = second.response.usage;
      if (second.response.stop_reason !== "refusal") {
        const secondParts = fillSources(second.parts);
        // Use Opus's answer if it fixed the problem (or the first one was broken).
        if (leaked || forced || !unsourcedNumbers(secondParts)) {
          response = second.response;
          parts = secondParts;
          raw = second.raw;
        }
      }
    }

    if (testModel) {
      return NextResponse.json({
        parts,
        backfilled,
        model: response.model,
        usage: firstUsage,
        firstModel: primaryModel,
        backupUsage,
        retried,
        quickFailed,
        raw,
        picked: chosen.map((d) => d.title),
        trimmed: keep.map((k, i) => (k ? `${k.length} of ${docLines[i].lines.length} lines` : "whole")),
        skimUsage,
        pickUsage,
      });
    }

    parts = dropLeaks(parts);

    // Save to History. If this fails (e.g. the history table isn't set up yet), still show the answer.
    const { error: saveError } = await supabase.from("questions").insert({ question, answer: parts });
    if (saveError) console.error("History save failed:", saveError.message);

    return NextResponse.json({ parts, rechecked: retried });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return failLog("Too many requests. Wait a minute and try again.", 429);
    if (e instanceof Anthropic.AuthenticationError) return failLog("The Claude API key was rejected. Check .env.local.", 500);
    if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) {
      return failLog("Docketr's Claude credit has run out. Add credit at console.anthropic.com → Billing, then try again.", 402);
    }
    if (e instanceof Anthropic.APIError) {
      console.error(`Claude API error ${e.status}`);
      return failLog("Claude had a problem. Try again in a moment.", 502);
    }
    return failLog("Something went wrong.", 500);
  }
}
