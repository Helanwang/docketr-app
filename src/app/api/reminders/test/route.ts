// POST /api/reminders/test: emails the signed-in user a sample reminder right now.
import { NextResponse } from "next/server";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { addDays, buildEmail, deadlinesOf, dedupeDeadlines, sendEmail, statusMapOf, today, type Deadline } from "@/lib/reminders";

export const runtime = "nodejs";

export async function POST() {
  if (!supabaseConfigured) return NextResponse.json({ error: "Supabase isn't connected." }, { status: 500 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { data: docs } = await supabase.from("documents").select("id, title, display_name, details");
  const now = today();
  const { data: st } = await supabase.from("deadline_status").select("document_id, detail_key, status, snoozed_until");
  const statuses = statusMapOf(st);
  let items: Deadline[] = (docs ?? []).flatMap((d) => deadlinesOf(d, now, statuses)).filter((d) => d.status === "open").filter((d) => d.daysLeft >= 0);
  items = dedupeDeadlines(items);
  items.sort((a, b) => a.daysLeft - b.daysLeft);
  items = items.slice(0, 3);

  // Nothing upcoming? Send a clearly-labelled example so the format can still be checked.
  let sample = false;
  if (items.length === 0) {
    sample = true;
    items = [
      {
        kind: "deadline",
        docId: "example",
        docName: "Example: Apartment lease",
        index: 0,
        label: "Notice to move out",
        value: "60 days before the end of the term",
        date: addDays(now, 7),
        quote: "Tenant must give written notice at least sixty (60) days before the end of the term.",
        daysLeft: 7,
        amount: null,
        status: "open",
        snoozedUntil: null,
      },
    ];
  }

  const error = await sendEmail(auth.user.email, buildEmail(items, { test: true }));
  if (error) {
    return NextResponse.json(
      {
        error: `Resend couldn't send it: ${error}. Without a verified domain, Resend only sends to the email you signed up to Resend with.`,
      },
      { status: 502 },
    );
  }
  return NextResponse.json({ sent: true, to: auth.user.email, sample });
}
