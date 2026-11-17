// Reminder logic: find deadlines, decide who needs an email, build and send it.
// Used by the daily job (/api/cron/reminders) and the "send a test" button.

import { createHmac, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";

export type DetailRow = {
  kind: string;
  label: string;
  value: string;
  date_iso: string | null;
  source_line: string;
};

export type Deadline = {
  kind: "deadline" | "date"; // a deadline you must act on, or a key date that's coming up (expiry, end, appointment)
  docId: string;
  docName: string;
  index: number; // position of this deadline inside the document's details list
  label: string;
  value: string;
  date: string; // YYYY-MM-DD
  quote: string;
  daysLeft: number; // negative = already passed
  amount: string | null; // a dollar amount found in the deadline's own line, if any
  status: "open" | "done" | "snoozed";
  snoozedUntil: string | null; // YYYY-MM-DD, only when snoozed
};

export type StatusRow = { document_id: string; detail_key: string; status: string; snoozed_until: string | null };
export type StatusMap = Map<string, { status: "done" | "snoozed"; snoozedUntil: string | null }>;

export function statusMapOf(rows: StatusRow[] | null | undefined): StatusMap {
  const m: StatusMap = new Map();
  for (const r of rows ?? []) {
    if (r.status === "done" || r.status === "snoozed") {
      m.set(`${r.document_id}:${r.detail_key}`, { status: r.status, snoozedUntil: r.snoozed_until });
    }
  }
  return m;
}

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

// "2026-11-18" -> "Wed, Nov 18, 2026" (the weekday lets you spot a wrong date at a glance)
export function prettyDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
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

// Labels of dates that describe the paper itself, not something that is about to happen.
const NOT_AN_EVENT = /birth|\bdob\b|issue|issued|purchase|invoice|statement|printed|created|filed|signed|effective|received|mailed|notice date|date of/i;

const KEY_DATE_HORIZON_DAYS = 730;

const MONEY = /\$\s?\d[\d,]*(?:\.\d{1,2})?/;
const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

// An amount we can vouch for: it appears in the deadline's own text, or an "amount" detail was
// copied from the very same line. We never guess from other parts of the document.
function amountFor(deadline: DetailRow, rows: DetailRow[]): string | null {
  const own = deadline.value.match(MONEY) ?? deadline.source_line.match(MONEY);
  if (own) return own[0].replace(/\s+/g, "");
  const line = norm(deadline.source_line);
  if (!line) return null;
  for (const r of rows) {
    if (r.kind !== "amount") continue;
    const other = norm(r.source_line);
    if (other && (other === line || other.includes(line) || line.includes(other))) return r.value;
  }
  return null;
}

// Every deadline in a document that has a real calendar date.
export function deadlinesOf(
  doc: { id: string; title: string; display_name: string | null; details: unknown },
  now = today(),
  statuses?: StatusMap,
): Deadline[] {
  const rows = Array.isArray(doc.details) ? (doc.details as DetailRow[]) : [];
  return rows.flatMap((d, index) => {
    if ((d.kind !== "deadline" && d.kind !== "date") || typeof d.date_iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date_iso)) return [];
    // Reject impossible dates like 2026-02-31 (Date would quietly roll them into March).
    if (Number.isNaN(Date.parse(`${d.date_iso}T00:00:00Z`)) || new Date(`${d.date_iso}T00:00:00Z`).toISOString().slice(0, 10) !== d.date_iso) return [];
    // Key dates (not deadlines) only matter while they're still ahead, and some are just facts
    // about the paper (birth, issue and purchase dates), so those never remind.
    // Far-off dates (a loan maturing in 2040) are left out of the list until they are within
    // 2 years, so the list stays useful. The 7-day and 1-day emails still go out when it's time.
    if (d.kind === "date") {
      const away = daysBetween(now, d.date_iso);
      if (away < 0 || away > KEY_DATE_HORIZON_DAYS || NOT_AN_EVENT.test(d.label ?? "")) return [];
    }
    const st = statuses?.get(`${doc.id}:${index}`);
    const snoozed = st?.status === "snoozed" && st.snoozedUntil !== null && st.snoozedUntil > now;
    return [
      {
        kind: d.kind,
        docId: doc.id,
        docName: doc.display_name || doc.title,
        index,
        label: d.label,
        value: d.value,
        date: d.date_iso,
        quote: d.source_line,
        daysLeft: daysBetween(now, d.date_iso),
        amount: amountFor(d, rows),
        status: st?.status === "done" ? "done" : snoozed ? "snoozed" : "open",
        snoozedUntil: snoozed ? st!.snoozedUntil : null,
      } satisfies Deadline,
    ];
  });
}

// The same deadline saved twice (a duplicate upload) should show once.
export function dedupeDeadlines(items: Deadline[]): Deadline[] {
  const seen = new Set<string>();
  return items.filter((d) => {
    const k = `${norm(d.docName)}|${norm(d.label)}|${d.date}|${norm(d.value)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---- One-click links in emails (mark done / snooze without signing in) ----
// The link carries a signature only this server can make, so nobody can guess it.
function secret(): string | null {
  return process.env.REMINDER_SECRET || process.env.CRON_SECRET || null;
}
export function signDeadline(docId: string, key: string): string | null {
  const s = secret();
  return s ? createHmac("sha256", s).update(`deadline:${docId}:${key}`).digest("hex").slice(0, 32) : null;
}
export function verifyDeadline(docId: string, key: string, sig: string): boolean {
  const good = signDeadline(docId, key);
  if (!good || sig.length !== good.length) return false;
  return timingSafeEqual(Buffer.from(good), Buffer.from(sig));
}
// Opens the saved document in the app (you sign in if needed). Not for the sample example.
export function sourceUrl(d: Pick<Deadline, "docId">): string | null {
  return /^[0-9a-f-]{36}$/i.test(d.docId) ? `${appUrl()}/documents/${d.docId}` : null;
}
export function manageUrl(d: Pick<Deadline, "docId" | "index">): string | null {
  if (!/^[0-9a-f-]{36}$/i.test(d.docId)) return null; // the sample example has no real document
  const sig = signDeadline(d.docId, String(d.index));
  return sig ? `${appUrl()}/r/manage?d=${d.docId}&k=${d.index}&s=${sig}` : null;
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

// The site's own address, used in email links. Set APP_URL on Vercel (private, server-only). The older
// NEXT_PUBLIC_APP_URL name still works. A trailing slash is removed so links never get "//".
export function appUrl(): string {
  const url = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return url.replace(/\/+$/, "");
}

const QUOTE_MAX = 240;
const clip = (q: string) => {
  const c = q.replace(/\s+/g, " ").trim();
  return c.length > QUOTE_MAX ? c.slice(0, QUOTE_MAX).trimEnd() + "…" : c;
};

// The email is built only from what Docketr saved: the label, the date, an amount only if it
// sits in the deadline's own line, and the exact quote. The weekday is shown so a wrong date
// is easy to spot. Each deadline links to a page where it can be marked done or snoozed.
export function buildEmail(items: Deadline[], opts: { test?: boolean } = {}) {
  const sorted = [...items].sort((a, b) => a.daysLeft - b.daysLeft);
  const first = sorted[0];
  const head = (d: Deadline) => `${d.label}${d.amount ? ` (${d.amount})` : ""}`;
  // A test looks like a real reminder, but its subject starts with "Test:" so it can't be mistaken
  // for one in the inbox (Helan, 2026-11-17). A quiet line at the bottom also says it was a test.
  const base = sorted.length === 1
      ? `${head(first)} ${whenText(first.daysLeft)}`
      : `${sorted.length} deadlines coming up. First: ${head(first)}, ${whenText(first.daysLeft)}`;
  const subject = opts.test ? `Test: ${base}` : base;

  // Each deadline is its own headline, "Prescription expires in 7 days", then the date and the
  // exact line from the document as its reference.
  const headline = (d: Deadline) => `${head(d)} ${whenText(d.daysLeft)}`;
  const rows = sorted
    .map((d) => {
      const link = manageUrl(d);
      const src = sourceUrl(d);
      return `
      <tr><td style="padding:22px 0;border-top:1px solid #0b0b0b22">
        <div style="font-family:Georgia,serif;font-size:28px;line-height:1.25;margin-bottom:6px">${esc(headline(d))}</div>
        <div style="font-size:15px;color:#5d5a52;margin-bottom:16px">${esc(prettyDay(d.date))}</div>
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;color:#5d5a52;border-top:1px dashed #0b0b0b40;padding-top:14px;margin-bottom:10px">SOURCE</div>
        <div style="font-size:14px;font-weight:700"><span style="display:inline-block;width:16px;height:16px;line-height:16px;background:#2f5bff;color:#FBFAF0;font-family:Helvetica,Arial,sans-serif;font-size:10px;font-weight:700;text-align:center;vertical-align:middle">1</span>&nbsp; ${src ? `<a href="${esc(src)}" style="color:#0b0b0b;text-decoration:underline">${esc(d.docName)}</a>` : esc(d.docName)}</div>
        <div style="font-family:Menlo,monospace;font-size:13px;line-height:1.5;color:#5d5a52;border-left:2px solid #2f5bff;padding-left:12px;margin-top:8px">&ldquo;${esc(clip(d.quote))}&rdquo;</div>
        ${link ? `<div style="margin-top:16px;font-size:14px"><a href="${esc(link)}" style="color:#2f5bff">Mark done or snooze &rarr;</a></div>` : ""}
      </td></tr>`;
    })
    .join("");

  const html = `<!doctype html><html><body style="margin:0;background:#FBFAF0;color:#0b0b0b;font-family:Helvetica,Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px">
      <tr><td style="font-family:Helvetica,Arial,sans-serif;font-weight:700;font-size:22px;letter-spacing:-0.03em;padding-bottom:20px">docketr</td></tr>
      ${rows}
      <tr><td style="padding:24px 0 8px"><a href="${esc(appUrl())}/reminders" style="background:#0b0b0b;color:#FBFAF0;text-decoration:none;padding:12px 18px;font-size:14px;display:inline-block">Open Docketr</a></td></tr>
      <tr><td style="font-size:12px;color:#5d5a52;padding-top:16px">Dates come from the documents you saved, so check them against the quoted line. Marked done? You won&rsquo;t hear about it again. You can turn reminders off in the Reminders tab.${opts.test ? " You sent yourself this email from Docketr to preview a reminder." : ""}</td></tr>
    </table>
  </td></tr></table></body></html>`;

  const text =
    sorted
      .map((d) => {
        const link = manageUrl(d);
        const src = sourceUrl(d);
        return `${headline(d)}\n${prettyDay(d.date)}\nSOURCE\n[1] ${d.docName}${src ? ` (${src})` : ""}\n"${clip(d.quote)}"${link ? `\nMark done or snooze: ${link}` : ""}`;
      })
      .join("\n\n") + `\n\nOpen Docketr: ${appUrl()}/reminders\nDates come from your saved documents, so check them against the quoted line.${opts.test ? "\nYou sent yourself this email from Docketr to preview a reminder." : ""}`;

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
