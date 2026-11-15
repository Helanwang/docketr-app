// GET /api/export: downloads everything Docketr has saved for the signed-in user as one JSON file
// (documents with their details and text, and the question history). Original files aren't included;
// each document page has its own download for those.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { splitArea } from "@/lib/organize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const [docs, questions] = await Promise.all([
    supabase
      .from("documents")
      .select("id, title, display_name, document_type, summary, details, full_text, folder_path, created_at")
      .order("created_at", { ascending: true }),
    supabase.from("questions").select("question, answer, created_at").order("created_at", { ascending: true }),
  ]);
  if (docs.error) {
    console.error("Export failed:", docs.error.message);
    return NextResponse.json({ error: "Couldn't read your documents. Try again." }, { status: 500 });
  }

  const day = new Date().toISOString().slice(0, 10);
  const body = {
    exported_on: day,
    account: { email: auth.user.email },
    note: "Original files (photos and PDFs) aren't in this file. Download each from its document page.",
    documents: (docs.data ?? []).map((d) => ({
      name: d.display_name || d.title,
      type: d.document_type,
      folder: splitArea(d.folder_path as string[] | null),
      added: d.created_at,
      summary: d.summary,
      details: d.details,
      full_text: d.full_text,
    })),
    questions: (questions.data ?? []).map((q) => ({ asked: q.created_at, question: q.question, answer: q.answer })),
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="docketr-export-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
