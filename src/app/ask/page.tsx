// The Ask tab: a conversation about your saved documents.
// Suggestions come from the person's own documents (upcoming deadlines first, then questions
// that fit each kind of document), built from details saved at upload, so they cost nothing.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { AskWithHistory } from "../ask-history";
import { CREDITS_PER_QUESTION, getPlan } from "@/lib/plan";
import { getUsage } from "@/lib/usage";
import type { Part } from "../answer-view";

export const dynamic = "force-dynamic";

type Row = {
  display_name: string | null;
  title: string;
  document_type: string;
  details: { kind: string; label?: string; date_iso?: string | null }[] | null;
  created_at: string;
};

// "2026-05 Nevada DMV Driver Record" → "Nevada DMV driver record"
// Only ordinary words are lowercased; names (Berkeley, Nevada, Eastridge…) stay as written.
const ORDINARY = new Set(
  "receipt record report card license licence permit prescription notice agreement transcript transcripts summary statement application request evidence notification interim driver authorization identification student parking loan aggregate official unofficial academic progress weekly class schedule eyeglass optometry biometrics privacy financial aid wage income immunization form limited term commuter fingerprint".split(" "),
);
function shortName(d: Row) {
  const n = (d.display_name || d.title).replace(/^\d{4}(-\d{2})?\s+/, "").trim();
  return n.replace(/\b([A-Z][a-z]+)\b/g, (w) => (ORDINARY.has(w.toLowerCase()) ? w.toLowerCase() : w));
}

// A pool of questions that fit the person's own documents, most useful first. The chat shows a
// few at a time and rotates through the rest. Built from saved details, so it costs nothing.
function suggestions(docs: Row[]): string[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const out: string[] = [];
  const add = (q: string) => !out.includes(q) && out.length < 16 && out.push(q);
  const is = (d: Row, re: RegExp) => re.test(`${d.document_type} ${d.title} ${d.display_name ?? ""}`);
  const year = (d: Row) => (d.display_name || d.title).match(/\b(20\d\d)\b/g)?.pop();

  // 1. Documents with a deadline coming up (soonest first).
  const upcoming = docs
    .map((d) => {
      const days = (d.details ?? [])
        .filter((x) => x.kind === "deadline" && x.date_iso)
        .map((x) => Math.round((new Date(`${x.date_iso}T00:00:00`).getTime() - today.getTime()) / 86400000))
        .filter((n) => n >= 0)
        .sort((a, b) => a - b)[0];
      return { d, days };
    })
    .filter((x) => x.days !== undefined)
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));
  for (const { d } of upcoming.slice(0, 3)) add(`What's due on my ${shortName(d)}?`);

  // 2. Questions that fit each kind of document (newest documents first).
  for (const d of docs) {
    const name = shortName(d);
    if (is(d, /lease|sublet|rental/i)) {
      const what = /sublet/i.test(d.title) ? "sublet" : "lease";
      add(`What does my ${what} say about moving out?`);
      add(`How much is my rent?`);
    } else if (is(d, /license|driver|identification|\bid\b|passport|permit card/i)) {
      add(`When does my ${name} expire?`);
    } else if (is(d, /receipt|invoice|bill/i)) {
      add(`How much did I pay for my ${name.replace(/\s*receipt$/i, "")}?`);
    } else if (is(d, /transcript|academic|grade|degree/i)) {
      add("What's my GPA?");
      add("What classes am I taking?");
    } else if (is(d, /tax|w-2|1098|1099|wage/i)) {
      const y = year(d);
      add(y ? `How much did I earn in ${y}?` : "How much did I earn last year?");
    } else if (is(d, /loan/i)) {
      add("How much was my student loan?");
    } else if (is(d, /financial aid/i)) {
      add("How much financial aid did I get?");
    } else if (is(d, /uscis|immigration|i-765|i-797|asylum/i)) {
      add(`What does my ${name} ask me to do?`);
    } else if (is(d, /medical|prescription|immuniz|vaccine/i)) {
      add(`What's on my ${name}?`);
    }
  }

  // 3. General ones that work for any set of papers.
  add("What do I need to do this month?");
  add("What ID numbers do I have?");
  add("What deadlines are coming up?");
  return out;
}

export default async function AskPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: docs } = await supabase
    .from("documents")
    .select("display_name, title, document_type, details, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const list = (docs ?? []) as Row[];

  // Past questions for the History list on the left (no table yet = just an empty list).
  const { data: past } = await supabase
    .from("questions")
    .select("id, question, answer, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  // A line about the plan and the monthly question limit, shown above the conversation.
  const plan = await getPlan(auth.user);
  const usage = plan.kind === "plus" ? await getUsage(supabase) : null;
  const note =
    plan.kind === "none"
      ? "You need an active plan to ask questions. Start one in Settings (Plan)."
      : usage
        ? `${usage.left} of ${usage.total} credits left this month (a question uses ${CREDITS_PER_QUESTION}). They reset ${usage.resets}.`
        : "";

  return (
    <main className="wrap wide ask-page">
      <Header email={auth.user.email} />
      <AskWithHistory
        hasDocs={list.length > 0}
        note={note}
        suggestions={suggestions(list)}
        items={(past ?? []).map((q) => ({
          id: q.id as string,
          question: q.question as string,
          answer: q.answer as Part[],
          createdAt: q.created_at as string,
        }))}
      />
    </main>
  );
}
