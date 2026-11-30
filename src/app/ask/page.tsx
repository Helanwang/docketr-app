// The Ask tab: a conversation about your saved documents.
// Suggestions are built only from details saved from the person's own documents (see suggestions()).
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { AskWithHistory } from "../ask-history";
import { getPlan } from "@/lib/plan";
import type { Part } from "../answer-view";

export const dynamic = "force-dynamic";

type Row = {
  display_name: string | null;
  title: string;
  document_type: string;
  details: Detail[] | null;
  created_at: string;
};
type Detail = { kind: string; label?: string; value?: string; date_iso?: string | null };

// "2026-05 Nevada DMV Driver Record" → "Nevada DMV driver record"
// Only ordinary words are lowercased; names (Berkeley, Nevada, Eastridge…) stay as written.
const ORDINARY = new Set(
  "receipt record report card license licence permit prescription notice agreement transcript transcripts summary statement application request evidence notification interim driver authorization identification student parking loan aggregate official unofficial academic progress weekly class schedule eyeglass optometry biometrics privacy financial aid wage income immunization form limited term commuter fingerprint".split(" "),
);
function shortName(d: Row) {
  const n = (d.display_name || d.title).replace(/^\d{4}(-\d{2})?\s+/, "").trim();
  return n.replace(/\b([A-Z][a-z]+)\b/g, (w) => (ORDINARY.has(w.toLowerCase()) ? w.toLowerCase() : w));
}

// "Security deposit" → "security deposit"; "UC Berkeley GPA" and "SEVIS ID" keep their capitals.
const lowerLabel = (s: string) => s.trim().replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase());

// A pool of questions about the person's own documents, most useful first. Every question is built
// from one detail Docketr actually saved from one of their documents (its label and value), so the
// answer is always in their papers. Nothing is guessed from the kind of document, and nothing is
// suggested before they have uploaded anything (Helan, 2026-11-30: suggestions that led to "I
// couldn't find that" were confusing). Built from saved details, so it costs nothing.
function suggestions(docs: Row[]): string[] {
  if (docs.length === 0) return [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysUntil = (iso: string) => Math.round((new Date(`${iso}T00:00:00`).getTime() - today.getTime()) / 86400000);
  const out: string[] = [];
  const add = (q: string) => !out.some((o) => o.toLowerCase() === q.toLowerCase()) && out.length < 16 && out.push(q);
  const usable = (x: Detail) => Boolean(x.label && x.value && x.label.length <= 40);

  // 1. Deadlines coming up (soonest first), each tied to its own document.
  const upcoming = docs
    .flatMap((d) => (d.details ?? []).filter((x) => x.kind === "deadline" && x.date_iso && usable(x) && daysUntil(x.date_iso) >= 0).map((x) => ({ d, x })))
    .sort((a, b) => daysUntil(a.x.date_iso!) - daysUntil(b.x.date_iso!));
  for (const { d, x } of upcoming.slice(0, 3)) add(`When is the ${lowerLabel(x.label!)} on my ${shortName(d)}?`);
  if (upcoming.length >= 2) add("What deadlines are coming up?");

  // 2. One or two concrete details from each document (newest documents first):
  // an amount first, then a key date, then any other labelled detail. Names are skipped
  // ("Who is the student name…" reads badly).
  for (const d of docs) {
    const details = (d.details ?? []).filter(usable);
    const pick = [
      details.find((x) => x.kind === "amount"),
      details.find((x) => x.kind === "date" && x.date_iso),
      details.find((x) => x.kind === "other"),
    ].filter(Boolean) as Detail[];
    for (const x of pick.slice(0, 2)) {
      const label = lowerLabel(x.label!);
      add(x.kind === "date" ? `When is the ${label} on my ${shortName(d)}?` : `What's the ${label} on my ${shortName(d)}?`);
    }
  }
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

  // Only people without a plan see a note here. Credits left are in Settings (Helan, 2026-11-17);
  // running out still shows a clear message when a question is asked.
  const plan = await getPlan(auth.user);
  const note = plan.kind === "none" ? "You need an active plan to ask questions. Start one in Settings (Plan)." : "";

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
