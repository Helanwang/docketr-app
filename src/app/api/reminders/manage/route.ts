// POST /api/reminders/manage { d, k, s, action }: the buttons on the email link page.
// No sign-in needed: the signed link (s) proves it came from a Docketr email.
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyDeadline } from "@/lib/reminders";
import { applyAction, isAction, isKey, isUuid } from "@/lib/deadline-actions";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!isUuid(body?.d) || !isKey(body?.k) || typeof body?.s !== "string" || !isAction(body?.action)) {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  if (!verifyDeadline(body.d, body.k, body.s)) return NextResponse.json({ error: "This link isn't valid." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "The server isn't set up for this yet." }, { status: 500 });
  const error = await applyAction(admin, body.d, body.k, body.action);
  if (error) {
    console.error("Email-link action failed:", error);
    return NextResponse.json({ error: "Couldn't save. Try again, or open Docketr." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
