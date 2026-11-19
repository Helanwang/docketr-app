// GET /api/cron/summary: the daily owner summary email (see src/lib/summary.ts). Vercel runs it every
// morning (vercel.json). Only the scheduler, or someone with CRON_SECRET, may run it.
// Add ?preview=1 to get the email as a web page instead of sending it (for checking the layout).
// Goes to SIGNUP_ALERT_TO, or Docketr's public contact address if that isn't set.
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/reminders";
import { buildSummary } from "@/lib/summary";

export const runtime = "nodejs";
export const maxDuration = 120;

const TO = process.env.SIGNUP_ALERT_TO || "helanwang_12@berkeley.edu";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  // On your own Mac (npm run dev at localhost) the preview works without the secret, for checking the layout.
  const url = new URL(request.url);
  const localPreview = process.env.NODE_ENV === "development" && url.hostname === "localhost" && url.searchParams.get("preview") === "1";
  if (!localPreview && (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set." }, { status: 500 });

  let mail;
  try {
    // Mondays (Pacific) also get the weekly profit check; ?profit=1 adds it on any day.
    const weekday = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "America/Los_Angeles" });
    mail = await buildSummary(admin, new Date(), weekday === "Mon" || url.searchParams.get("profit") === "1");
  } catch (e) {
    console.error("Daily summary couldn't read its data:", e);
    return NextResponse.json({ error: "Couldn't read the data. Nothing was sent." }, { status: 500 });
  }

  if (url.searchParams.get("preview") === "1") {
    return new NextResponse(`<p><b>Subject:</b> ${mail.subject}</p><hr>${mail.html}`, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  const error = await sendEmail(TO, mail);
  if (error) return NextResponse.json({ error }, { status: 500 });
  return NextResponse.json({ sent: true, to: TO, subject: mail.subject });
}
