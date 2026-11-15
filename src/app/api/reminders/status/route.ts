// POST /api/reminders/status { docId, key, action } for the signed-in user.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { applyAction, isAction, isKey, isUuid } from "@/lib/deadline-actions";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!isUuid(body?.docId) || !isKey(body?.key) || !isAction(body?.action)) {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const error = await applyAction(supabase, body.docId, body.key, body.action);
  if (error) {
    console.error("Deadline status failed:", error);
    return NextResponse.json({ error: "Couldn't save. Did you run supabase/update-12-deadline-status.sql?" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
