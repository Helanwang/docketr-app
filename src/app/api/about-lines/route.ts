// POST /api/about-lines
// Fills in the one-sentence "about" line (top of a document's page) for documents saved before
// it existed (update-19, 2026-11-18). Only the signed-in user's own documents (database rules),
// only ones missing it. Uses the small, cheap model on the title, type and existing summary;
// the file isn't re-read.

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST() {
  if (!supabaseConfigured) return NextResponse.json({ error: "Supabase isn't connected." }, { status: 500 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { data: docs, error } = await supabase
    .from("documents")
    .select("id, title, document_type, summary")
    .is("about", null);
  if (error) {
    return NextResponse.json(
      { error: "The about column is missing. Run supabase/update-19-about.sql first." },
      { status: 500 },
    );
  }

  const client = new Anthropic();
  let updated = 0;
  const problems: string[] = [];
  for (const d of docs ?? []) {
    const res = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1024, // room to think first; the reply itself is one sentence
      messages: [
        {
          role: "user",
          content: `Write one full sentence, at most 22 words, for the top of this document's page: what kind of document it is, who issued it, and what it is for. Plain words, no owner's name, end with a period. Example: "A June 2026 offer letter from Morgan Stanley for a part-time wealth management internship in Menlo Park." Reply with the sentence only.\n\nTitle: ${d.title}\nType: ${d.document_type}\nSummary: ${d.summary}`,
        },
      ],
    });
    const text = res.content.find((b) => b.type === "text")?.text.trim().replace(/^["']|["']$/g, "");
    if (!text) { problems.push(`empty reply (${res.stop_reason})`); continue; }
    const { data: saved, error: saveError } = await supabase
      .from("documents")
      .update({ about: text.slice(0, 220) })
      .eq("id", d.id)
      .select("id");
    if (saveError) problems.push(`save failed: ${saveError.message}`);
    else if (!saved?.length) problems.push("save changed no rows");
    if (saved?.length) updated++; // count only rows the database actually changed
  }
  return NextResponse.json({ found: docs?.length ?? 0, updated, problems });
}
