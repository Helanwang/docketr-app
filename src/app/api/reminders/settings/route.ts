// POST /api/reminders/settings { enabled } turns the user's reminder emails on or off.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== "boolean") return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const { data, error } = await supabase
    .from("profiles")
    .upsert({ user_id: auth.user.id, reminders_enabled: body.enabled })
    .select("user_id");
  if (error || !data?.length) {
    return NextResponse.json({ error: "Couldn't save. Did you run supabase/update-6-reminders.sql?" }, { status: 500 });
  }
  return NextResponse.json({ enabled: body.enabled });
}
