// POST /api/notify-signup: emails Helan when someone new confirms their email (Helan, 2026-11-19).
// Called by the confirm page right after a sign-up is confirmed, while that browser is still signed in
// as the new person, so the server can check who it is. Only sends if the email was confirmed in the
// last 10 minutes, so a repeat call or an old account can't trigger it again.
// The alert goes to SIGNUP_ALERT_TO, or Docketr's public contact address if that isn't set.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/reminders";

const TO = process.env.SIGNUP_ALERT_TO || "helanwang_12@berkeley.edu";
const FRESH_MS = 10 * 60 * 1000;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function POST() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email || !user.email_confirmed_at) return NextResponse.json({ sent: false }, { status: 401 });
  if (Date.now() - new Date(user.email_confirmed_at).getTime() > FRESH_MS) return NextResponse.json({ sent: false });

  const when = new Date(user.email_confirmed_at).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const subject = `New Docketr sign-up: ${user.email}`;
  const text = `${user.email} just signed up and confirmed their email (${when} Pacific).\n\nSee all accounts in Supabase → Authentication → Users.`;
  const html = `<div style="font-family: Georgia, serif;"><p><b>${esc(user.email)}</b> just signed up and confirmed their email (${esc(when)} Pacific).</p><p>See all accounts in Supabase → Authentication → Users.</p></div>`;

  const error = await sendEmail(TO, { subject, html, text });
  if (error) console.error("Sign-up alert failed:", error);
  return NextResponse.json({ sent: !error });
}
