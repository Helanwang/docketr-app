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

  // Delete the details first and check a row really went (RLS can silently match nothing).
  const { data: gone, error } = await supabase.from("documents").delete().eq("id", id).select("id");
  if (error || !gone?.length) {
    console.error("Delete failed:", error?.message ?? "no row deleted");
    return NextResponse.json({ error: "Couldn't delete. Try again." }, { status: 500 });
  }
  // Remove the original file only if no other saved document still uses it (duplicates of the
  // same upload share one file).
  const { count } = await supabase.from("documents").select("id", { count: "exact", head: true }).eq("file_path", doc.file_path);
  if ((count ?? 0) === 0) await supabase.storage.from("documents").remove([doc.file_path]);
  return NextResponse.json({ ok: true });
}
