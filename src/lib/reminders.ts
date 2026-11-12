// Reminder logic: find deadlines, decide who needs an email, build and send it.
// Used by the daily job (/api/cron/reminders) and the "send a test" button.

import { Resend } from "resend";

export type DetailRow = {
  kind: string;
  label: string;
  value: string;
  date_iso: string | null;
  source_line: string;
};

export type Deadline = {
  docId: string;
  docName: string;
  index: number; // position of this deadline inside the document's details list
  label: string;
  value: string;
  date: string; // YYYY-MM-DD
  quote: string;
  daysLeft: number; // negative = already passed
};

// "Today" in Pacific time, as YYYY-MM-DD, so reminders line up with Helan's morning.
export function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((Date.parse(`${toISO}T00:00:00Z`) - Date.parse(`${fromISO}T00:00:00Z`)) / 86_400_000);
}

// "2026-11-18" -> "Nov 18, 2026"
export function prettyDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function whenText(daysLeft: number): string {
  if (daysLeft === 0) return "today";
  if (daysLeft === 1) return "tomorrow";
  if (daysLeft < 0) return `${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago`;
  return `in ${daysLeft} days`;
}

// Every deadline in a document that has a real calendar date.
export function deadlinesOf(
  doc: { id: string; title: string; display_name: string | null; details: unknown },
  now = today(),
): Deadline[] {
  const rows = Array.isArray(doc.details) ? (doc.details as DetailRow[]) : [];
  return rows.flatMap((d, index) =>
    d.kind === "deadline" && typeof d.date_iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date_iso)
      ? [
          {
            docId: doc.id,
            docName: doc.display_name || doc.title,
            index,
            label: d.label,
            value: d.value,
            date: d.date_iso,
            quote: d.source_line,
            daysLeft: daysBetween(now, d.date_iso),
          },
        ]
      : [],
  );
}

// Which reminder a deadline is due for today: 1 (tomorrow or today), 7 (within a week), or none.
export function tierFor(daysLeft: number): 1 | 7 | null {
  if (daysLeft < 0) return null;
  if (daysLeft <= 1) return 1;
  if (daysLeft <= 7) return 7;
  return null;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export function buildEmail(items: Deadline[], opts: { test?: boolean } = {}) {
  const sorted = [...items].sort((a, b) => a.daysLeft - b.daysLeft);
  const first = sorted[0];
  const subject = opts.test
    ? "Test reminder from Docketr"
    : sorted.length === 1
      ? `Reminder: ${first.label} is ${whenText(first.daysLeft)}`
      : `${sorted.length} deadlines coming up`;

  const rows = sorted
    .map(
      (d) => `
      <tr><td style="padding:16px 0;border-top:1px solid #0b0b0b22">
        <div style="font-family:Menlo,monospace;font-size:11px;color:#5d5a52">${esc(d.docName)}</div>
        <div style="font-size:17px;font-weight:600;margin:4px 0">${esc(d.label)}: ${esc(d.value)}</div>
        <div style="font-size:14px;margin-bottom:6px"><b>${esc(whenText(d.daysLeft))}</b> (${esc(prettyDate(d.date))})</div>
        <div style="font-family:Menlo,monospace;font-size:12px;color:#5d5a52;border-left:2px solid #2f5bff;padding-left:10px">&ldquo;${esc(
          d.quote.length > 240 ? d.quote.slice(0, 240).trimEnd() + "…" : d.quote,
        )}&rdquo;</div>
      </td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html><body style="margin:0;background:#FBFAF0;color:#0b0b0b;font-family:Helvetica,Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px">
      <tr><td style="font-family:Helvetica,Arial,sans-serif;font-weight:700;font-size:22px;letter-spacing:-0.03em;padding-bottom:20px">docketr</td></tr>
      <tr><td style="font-family:Georgia,serif;font-size:28px;padding-bottom:8px">${
        opts.test ? "This is how your reminders will look." : sorted.length === 1 ? "A deadline is coming up." : "Deadlines are coming up."
      }</td></tr>
      ${rows}
      <tr><td style="padding:24px 0 8px"><a href="${esc(appUrl())}/reminders" style="background:#0b0b0b;color:#FBFAF0;text-decoration:none;padding:12px 18px;font-size:14px;display:inline-block">Open Docketr</a></td></tr>
      <tr><td style="font-size:12px;color:#5d5a52;padding-top:16px">You get these because you saved these documents in Docketr. Turn reminders off any time in the Reminders tab.</td></tr>
    </table>
  </td></tr></table></body></html>`;

  const text =
    sorted.map((d) => `${d.docName}\n${d.label}: ${d.value}\n${whenText(d.daysLeft)} (${prettyDate(d.date)})\n"${d.quote}"`).join("\n\n") +
    `\n\nOpen Docketr: ${appUrl()}/reminders\nTurn reminders off in the Reminders tab.`;

  return { subject, html, text };
}

export function resendReady(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

// Sends one email through Resend. Returns an error message, or null on success.
export async function sendEmail(to: string, mail: { subject: string; html: string; text: string }): Promise<string | null> {
  if (!process.env.RESEND_API_KEY) return "No Resend key yet. Add RESEND_API_KEY to .env.local.";
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.REMINDER_FROM || "Docketr <onboarding@resend.dev>",
    to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
  return error ? error.message : null;
}
