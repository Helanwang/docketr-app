// POST /api/share/<id>  turns a share link off (it stops working right away).
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  // RLS: only your own links can be changed. Check a row really changed.
  const { data, error } = await supabase.from("shares").update({ revoked: true }).eq("id", id).select("id");
  if (error || !data?.length) return NextResponse.json({ error: "Couldn't turn off that link." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
