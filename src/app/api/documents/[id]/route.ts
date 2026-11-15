import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// GET: what the source preview needs: the document's text and a 1-hour link to the original file.
// RLS means someone else's document id simply returns "Not found".
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: doc } = await supabase
    .from("documents")
    .select("title, display_name, mime_type, file_path, full_text, summary")
    .eq("id", id)
    .single();
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.file_path, 3600);
  return NextResponse.json({
    title: doc.display_name || doc.title,
    mime_type: doc.mime_type,
    text: doc.full_text || doc.summary || "",
    file_url: signed?.signedUrl ?? null,
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: doc } = await supabase.from("documents").select("file_path").eq("id", id).single();
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });

  await supabase.storage.from("documents").remove([doc.file_path]);
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Couldn't delete." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
