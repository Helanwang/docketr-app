// The Ask tab: a conversation about your saved documents.
// Suggestions come from the person's own documents (upcoming deadlines first, then recent
// documents), built from details saved at upload, so they cost nothing.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Ask } from "../ask";

export const dynamic = "force-dynamic";

type Row = {
  display_name: string | null;
  title: string;
  document_type: string;
  details: { kind: string; label?: string; date_iso?: string | null }[] | null;
  created_at: string;
};

// "2026-05 Nevada DMV Driver Record" → "Nevada DMV driver record"
function shortName(d: Row) {
  const n = (d.display_name || d.title).replace(/^\d{4}(-\d{2})?\s+/, "").trim();
  return n.charAt(0) + n.slice(1).replace(/\b([A-Z])([a-z]+)\b/g, (m, a, b) => (/^(DMV|USCIS|IRS|UC)$/.test(m) ? m : a.toLowerCase() + b));
}

function suggestions(docs: Row[]): string[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const out: string[] = [];
  const add = (q: string) => !out.includes(q) && out.length < 4 && out.push(q);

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
  for (const { d } of upcoming.slice(0, 2)) add(`What's due on my ${shortName(d)}?`);

  // 2. A lease or sublet: the questions people most often have.
  const lease = docs.find((d) => /lease|sublet|rental/i.test(`${d.document_type} ${d.title}`));
  if (lease) add(`What does my ${/sublet/i.test(lease.title) ? "sublet" : "lease"} say about moving out?`);

  // 3. General ones that work for any set of papers.
  add("What do I need to do this month?");
  add("What ID numbers do I have?");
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

  return (
    <main className="wrap ask-page">
      <Header email={auth.user.email} />
      <Ask hasDocs={list.length > 0} suggestions={suggestions(list)} />
    </main>
  );
}
