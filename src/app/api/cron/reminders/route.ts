// GET /api/cron/reminders: the daily job. Vercel calls it every morning (see vercel.json).
// For each user with deadlines due in 7 days or 1 day that we haven't emailed about yet,
// sends ONE email listing them, then records what was sent so nothing repeats.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlan, hasAccess } from "@/lib/plan";
import { buildEmail, dedupeDeadlines, deadlinesOf, sendEmail, statusMapOf, tierFor, today, type Deadline, type StatusRow } from "@/lib/reminders";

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

  // Supabase returns at most ~1000 rows per request, so read everything page by page. Reading
  // only the first page would make the "already sent" list incomplete and re-send old reminders.
  async function all<T>(table: string, columns: string, orderBy: string[]): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      let q = admin!.from(table).select(columns);
      for (const col of orderBy) q = q.order(col); // a full, unique order keeps pages from overlapping
      const { data, error } = await q.range(from, from + 999);
      if (error) throw new Error(`${table}: ${error.message}`);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < 1000) return out;
    }
  }

  let docs: { id: string; user_id: string; title: string; display_name: string | null; details: unknown }[];
  let off: { user_id: string }[];
  let sent: { document_id: string; detail_key: string; days_before: number }[];
  let statusRows: StatusRow[];
  type Doc = (typeof docs)[number];
  type Sent = (typeof sent)[number];
  try {
    [docs, off, sent, statusRows] = await Promise.all([
      all<Doc>("documents", "id, user_id, title, display_name, details", ["id"]),
      admin.from("profiles").select("user_id").eq("reminders_enabled", false).then((r) => (r.data ?? []) as { user_id: string }[]),
      all<Sent>("reminders_sent", "document_id, detail_key, days_before", ["document_id", "detail_key", "days_before"]),
      all<StatusRow>("deadline_status", "document_id, detail_key, status, snoozed_until", ["document_id", "detail_key"]).catch(() => [] as StatusRow[]), // table missing = update-12 not run yet
    ]);
  } catch (e) {
    // Never send on partial data: a wrong "not sent yet" answer means a duplicate email.
    console.error("Reminder job couldn't read its data:", e);
    return NextResponse.json({ error: "Couldn't read the data. Nothing was sent." }, { status: 500 });
  }

  const optedOut = new Set(off.map((p) => p.user_id));
  const already = new Set(sent.map((s) => `${s.document_id}:${s.detail_key}:${s.days_before}`));
  const statuses = statusMapOf(statusRows);

  // What's due today, per user. Done and snoozed deadlines are skipped. A duplicate upload of the
  // same document is emailed once, but every copy is logged as sent.
  type Due = { item: Deadline; tier: 1 | 7; copies: Deadline[] };
  const byUser = new Map<string, Due[]>();
  for (const doc of docs) {
    if (optedOut.has(doc.user_id)) continue;
    for (const item of deadlinesOf(doc, now, statuses)) {
      if (item.status !== "open") continue;
      const tier = tierFor(item.daysLeft);
      if (!tier || already.has(`${item.docId}:${item.index}:${tier}`)) continue;
      const list = byUser.get(doc.user_id) ?? [];
      const twin = list.find((d) => dedupeDeadlines([d.item, item]).length === 1 && d.tier === tier);
      if (twin) twin.copies.push(item);
      else list.push({ item, tier, copies: [item] });
      byUser.set(doc.user_id, list);
    }
  }

  let emails = 0;
  let failed = 0;
  for (const [userId, due] of byUser) {
    const { data: u } = await admin.auth.admin.getUserById(userId);
    const to = u?.user?.email;
    if (!to) continue;
    // Reminders are part of the paid plan: nothing is sent when there's no active plan.
    // (If Stripe can't be reached, getPlan says "no plan", so a reminder is skipped rather than guessed.)
    if (!hasAccess(await getPlan({ id: userId, email: to }))) continue;
    const error = await sendEmail(to, buildEmail(due.map((d) => d.item)));
    if (error) {
      console.error("Reminder email failed:", error);
      failed++;
      continue;
    }
    emails++;
    await admin.from("reminders_sent").upsert(
      due.flatMap((d) => d.copies.map((c) => ({ document_id: c.docId, detail_key: String(c.index), days_before: d.tier }))),
      { onConflict: "document_id,detail_key,days_before", ignoreDuplicates: true },
    );
  }

  return NextResponse.json({ date: now, users: byUser.size, emails, failed });
}
