// POST /api/one-liners
// Fills in the short list description for documents saved before one-liners existed.
// Only touches the signed-in user's own documents (database rules), and only ones missing it.
// Uses the small, cheap model on the title and existing summary; the file isn't re-read.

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
    .is("one_liner", null);
  if (error) {
    return NextResponse.json(
      { error: "The one_liner column is missing. Run supabase/update-9-one-liner.sql first." },
      { status: 500 },
    );
  }

  const client = new Anthropic();
  let updated = 0;
  const problems: string[] = [];
  for (const d of docs ?? []) {
    const res = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1024, // room to think first; the reply itself is one short line
      messages: [
        {
          role: "user",
          content: `Write one short line under 60 characters for a document list: what this document is plus its key point. No owner's name, no full sentence, no ending period. Reply with the line only.\n\nTitle: ${d.title}\nType: ${d.document_type}\nSummary: ${d.summary}`,
        },
      ],
    });
    const text = res.content.find((b) => b.type === "text")?.text.trim().replace(/^["']|["'.]$/g, "");
    if (!text) { problems.push(`empty reply (${res.stop_reason})`); continue; }
    const { data: saved, error: saveError } = await supabase
      .from("documents")
      .update({ one_liner: text.slice(0, 90) })
      .eq("id", d.id)
      .select("id");
    if (saveError) problems.push(`save failed: ${saveError.message}`);
    else if (!saved?.length) problems.push("save changed no rows");
    if (saved?.length) updated++; // count only rows the database actually changed
  }
  return NextResponse.json({ found: docs?.length ?? 0, updated, problems });
}
