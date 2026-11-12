// GET /api/cron/reminders: the daily job. Vercel calls it every morning (see vercel.json).
// For each user with deadlines due in 7 days or 1 day that we haven't emailed about yet,
// sends ONE email listing them, then records what was sent so nothing repeats.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildEmail, deadlinesOf, sendEmail, tierFor, today, type Deadline } from "@/lib/reminders";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(request: Request) {
  // Only the scheduler (or you, with the secret) may run this.
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET isn't set." }, { status: 500 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set." }, { status: 500 });

  const now = today();
  const [{ data: docs }, { data: off }, { data: sent }] = await Promise.all([
    admin.from("documents").select("id, user_id, title, display_name, details").limit(5000),
    admin.from("profiles").select("user_id").eq("reminders_enabled", false),
    admin.from("reminders_sent").select("document_id, detail_key, days_before"),
  ]);

  const optedOut = new Set((off ?? []).map((p) => p.user_id as string));
  const already = new Set((sent ?? []).map((s) => `${s.document_id}:${s.detail_key}:${s.days_before}`));

  // Group what's due today by user.
  const byUser = new Map<string, { item: Deadline; tier: 1 | 7 }[]>();
  for (const doc of docs ?? []) {
    if (optedOut.has(doc.user_id)) continue;
    for (const item of deadlinesOf(doc, now)) {
      const tier = tierFor(item.daysLeft);
      if (!tier || already.has(`${item.docId}:${item.index}:${tier}`)) continue;
      byUser.set(doc.user_id, [...(byUser.get(doc.user_id) ?? []), { item, tier }]);
    }
  }

  let emails = 0;
  let failed = 0;
  for (const [userId, due] of byUser) {
    const { data: u } = await admin.auth.admin.getUserById(userId);
    const to = u?.user?.email;
    if (!to) continue;
    const error = await sendEmail(to, buildEmail(due.map((d) => d.item)));
    if (error) {
      console.error("Reminder email failed:", error);
      failed++;
      continue;
    }
    emails++;
    await admin.from("reminders_sent").upsert(
      due.map((d) => ({ document_id: d.item.docId, detail_key: String(d.item.index), days_before: d.tier })),
      { onConflict: "document_id,detail_key,days_before", ignoreDuplicates: true },
    );
  }

  return NextResponse.json({ date: now, users: byUser.size, emails, failed });
}
