// POST /api/batch/dismiss { id }  removes a file that couldn't be read (and its saved original).
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  const { data: row } = await supabase.from("pending_uploads").select("id, file_path").eq("id", id).eq("status", "failed").single();
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await supabase.storage.from("documents").remove([row.file_path]);
  await supabase.from("pending_uploads").delete().eq("id", row.id);
  return NextResponse.json({ ok: true });
}
