// POST /api/feedback { message }: saves a message from the signed-in person (see update-18-feedback.sql).
// At most 10 a day per person, so the form can't be used to flood the table.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MAX = 2000;
const PER_DAY = 10;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  if (message.length > MAX) return NextResponse.json({ error: `Keep it under ${MAX} characters.` }, { status: 400 });

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await supabase
    .from("feedback")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  if (!countError && (count ?? 0) >= PER_DAY) {
    return NextResponse.json({ error: "You've sent a lot today. Try again tomorrow." }, { status: 429 });
  }

  const { error } = await supabase.from("feedback").insert({ message });
  if (error) {
    console.error("Feedback save failed:", error.message);
    return NextResponse.json({ error: "Couldn't send that. Did you run supabase/update-18-feedback.sql?" }, { status: 500 });
  }
  return NextResponse.json({ sent: true });
}
