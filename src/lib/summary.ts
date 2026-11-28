// The daily owner summary (Helan, 2026-11-19): one email each morning with how Docketr is being used.
// Server-only: reads every account with the service key. Sent by /api/cron/summary.
//
// Per person: plan, sign-up date, last sign-in, uploads and questions (last 24 hours and this month),
// Docketr credits used this month (out of 100), real Claude cost this month, and a flag when something
// needs attention. Totals for the last 24 hours on top, and which life areas new documents went into.
// Dollar amounts here are for Helan only; users only ever see credits.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { CREDITS_PER_QUESTION, CREDITS_PER_UPLOAD, PLUS_AI_BUDGET_USD, PLUS_CREDITS_PER_MONTH, getPlan, type Plan } from "@/lib/plan";
import { monthStart } from "@/lib/usage";
import { profitFor, profitHtml, profitText, type Profit } from "@/lib/profit";

type Usage = { user_id: string; kind: "upload" | "question"; created_at: string };
type Cost = { user_id: string; cost_usd: number | string; created_at: string };
type Doc = { user_id: string; folder_path: string[] | null; created_at: string };
type Feedback = { user_id: string; message: string; created_at: string };
type Problem = { user_id: string; kind: string; message: string; created_at: string };

export type Row = {
  email: string;
  plan: string;
  signedUp: string;
  lastSignIn: string;
  lastActive: string;
  docsTotal: number;
  problemsDay: number;
  uploadsDay: number;
  questionsDay: number;
  uploadsMonth: number;
  questionsMonth: number;
  credits: number;
  costMonth: number;
  flag: string;
};

const DAY = 24 * 60 * 60 * 1000;
const fmtDay = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" }) : "never";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const money = (n: number) => `$${n.toFixed(2)}`;

function planLabel(p: Plan): string {
  if (p.kind === "owner") return "Owner";
  if (p.kind === "none") return "No plan";
  if (p.kind === "free") return "Free trial";
  return p.cancelling ? "Paying (cancelling)" : "Paying";
}

// Reads a whole table in pages of 1000 (Supabase's per-request cap).
async function all<T>(admin: SupabaseClient, table: string, columns: string, since?: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = admin.from(table).select(columns).order("created_at").order("user_id");
    if (since) q = q.gte("created_at", since);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function allUsers(admin: SupabaseClient): Promise<User[]> {
  const out: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`users: ${error.message}`);
    out.push(...data.users);
    if (data.users.length < 1000) return out;
  }
}

// withProfit: add the weekly profit check (the cron route turns it on for Mondays, Pacific time).
export async function buildSummary(admin: SupabaseClient, now = new Date(), withProfit = false) {
  const dayAgo = new Date(now.getTime() - DAY).toISOString();
  const month = monthStart(now).toISOString();

  const [users, usageEver, costs, docsEver, feedback, problems] = await Promise.all([
    allUsers(admin),
    all<Usage>(admin, "usage_events", "user_id, kind, created_at"),
    all<Cost>(admin, "ai_costs", "user_id, cost_usd, created_at", month).catch(() => [] as Cost[]),
    all<Doc>(admin, "documents", "user_id, folder_path, created_at").catch(() => [] as Doc[]),
    all<Feedback>(admin, "feedback", "user_id, message, created_at", dayAgo).catch(() => [] as Feedback[]),
    // Failed uploads and questions (update-20), plus batch uploads that failed to be read.
    all<Problem>(admin, "app_errors", "user_id, kind, message, created_at", dayAgo).catch(() => [] as Problem[]),
    all<{ user_id: string; error: string | null; status: string; created_at: string }>(admin, "pending_uploads", "user_id, error, status, created_at", dayAgo)
      .then((r) => r.filter((p) => p.status === "failed").map((p) => ({ user_id: p.user_id, kind: "upload", message: p.error || "Batch upload failed.", created_at: p.created_at })))
      .catch(() => [] as Problem[]),
  ]).then(([u, ue, c, d, fb, errs, batchErrs]) => [u, ue, c, d, fb, [...errs, ...batchErrs]] as const);
  const usageMonth = usageEver.filter((e) => e.created_at >= month);
  const docsMonth = docsEver.filter((d) => d.created_at >= month);

  const everUploaded = new Set(usageEver.filter((e) => e.kind === "upload").map((e) => e.user_id));
  const lastUse = new Map<string, string>();
  for (const e of usageEver) if ((lastUse.get(e.user_id) ?? "") < e.created_at) lastUse.set(e.user_id, e.created_at);

  // Stripe is asked once per person (fine at this size).
  const plans = await Promise.all(users.map((u) => getPlan(u).catch(() => ({ kind: "none" }) as Plan)));

  const rows: Row[] = users.map((u, i) => {
    const mine = usageMonth.filter((e) => e.user_id === u.id);
    const day = mine.filter((e) => e.created_at >= dayAgo);
    const uploadsMonth = mine.filter((e) => e.kind === "upload").length;
    const questionsMonth = mine.filter((e) => e.kind === "question").length;
    const credits = uploadsMonth * CREDITS_PER_UPLOAD + questionsMonth * CREDITS_PER_QUESTION;
    const costMonth = costs.filter((c) => c.user_id === u.id).reduce((s, c) => s + Number(c.cost_usd), 0);
    const plan = plans[i];

    const flags: string[] = [];
    const myProblems = problems.filter((p) => p.user_id === u.id);
    const failedUploads = myProblems.filter((p) => p.kind === "upload").length;
    const failedQuestions = myProblems.filter((p) => p.kind === "question").length;
    if (failedUploads) flags.push(`${failedUploads} failed upload${failedUploads > 1 ? "s" : ""}`);
    if (failedQuestions) flags.push(`${failedQuestions} failed question${failedQuestions > 1 ? "s" : ""}`);
    const age = (now.getTime() - new Date(u.created_at).getTime()) / DAY;
    if (!everUploaded.has(u.id) && u.email_confirmed_at && age >= 1) flags.push(`No upload yet (joined ${Math.floor(age)}d ago)`);
    if (plan.kind === "plus" && plan.cancelling) flags.push("Cancelling");
    if (plan.kind === "plus" && credits >= PLUS_CREDITS_PER_MONTH * 0.8) flags.push(`Near credit limit (${credits}/${PLUS_CREDITS_PER_MONTH})`);
    if (plan.kind === "plus" && costMonth >= PLUS_AI_BUDGET_USD * 0.8) flags.push(`High AI cost (${money(costMonth)})`);
    const last = lastUse.get(u.id);
    if (last && now.getTime() - new Date(last).getTime() > 7 * DAY) flags.push("Inactive 7+ days");
    if (!u.email_confirmed_at) flags.push("Email not confirmed");

    return {
      email: u.email ?? "(no email)",
      plan: planLabel(plan),
      signedUp: fmtDay(u.created_at),
      lastSignIn: fmtDay(u.last_sign_in_at),
      lastActive: fmtDay(lastUse.get(u.id)),
      docsTotal: docsEver.filter((d) => d.user_id === u.id).length,
      problemsDay: myProblems.length,
      uploadsDay: day.filter((e) => e.kind === "upload").length,
      questionsDay: day.filter((e) => e.kind === "question").length,
      uploadsMonth,
      questionsMonth,
      credits,
      costMonth,
      flag: flags.join("; "),
    };
  });
  // Most active first, then newest sign-ups.
  rows.sort((a, b) => b.uploadsMonth + b.questionsMonth - (a.uploadsMonth + a.questionsMonth) || a.email.localeCompare(b.email));

  const newSignups = users.filter((u) => u.created_at >= dayAgo).map((u) => u.email ?? "(no email)");
  const activeDay = new Set(usageMonth.filter((e) => e.created_at >= dayAgo).map((e) => e.user_id)).size;
  const totals = {
    users: users.length,
    paying: plans.filter((p) => p.kind === "plus").length,
    newSignups,
    activeDay,
    uploadsDay: rows.reduce((s, r) => s + r.uploadsDay, 0),
    questionsDay: rows.reduce((s, r) => s + r.questionsDay, 0),
    costDay: costs.filter((c) => c.created_at >= dayAgo).reduce((s, c) => s + Number(c.cost_usd), 0),
    costMonth: rows.reduce((s, r) => s + r.costMonth, 0),
  };

  const areaCount = new Map<string, number>();
  for (const d of docsMonth) {
    const area = d.folder_path?.[0] || "Not filed";
    areaCount.set(area, (areaCount.get(area) ?? 0) + 1);
  }
  const areas = [...areaCount.entries()].sort((a, b) => b[1] - a[1]);
  const needAttention = rows.filter((r) => r.flag);
  const emailOf = new Map(users.map((u) => [u.id, u.email ?? "(no email)"]));
  const newFeedback = feedback.map((f) => ({ email: emailOf.get(f.user_id) ?? "(unknown)", message: f.message }));
  // What went wrong, grouped by person and message, so ten copies of one error read as one line.
  const problemGroups = new Map<string, { email: string; kind: string; message: string; count: number }>();
  for (const p of problems) {
    const key = `${p.user_id}|${p.kind}|${p.message}`;
    const g = problemGroups.get(key) ?? { email: emailOf.get(p.user_id) ?? "(unknown)", kind: p.kind, message: p.message, count: 0 };
    g.count++;
    problemGroups.set(key, g);
  }
  const problemList = [...problemGroups.values()].sort((a, b) => b.count - a.count);

  // Weekly profit check: the last 7 days, and this month so far (only payers who aren't the owner count).
  let profit: Profit[] = [];
  if (withProfit) {
    const payers = plans.filter((p) => p.kind === "plus").length;
    profit = await Promise.all([
      profitFor(admin, "Last 7 days", new Date(now.getTime() - 7 * DAY), now, payers),
      profitFor(admin, "This month so far", monthStart(now), now, payers),
    ]);
  }

  const dateLabel = now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
  const subject = `Docketr daily: ${newSignups.length} new, ${activeDay} active, ${totals.uploadsDay} uploads${problems.length ? `, ${problems.length} problems` : ""}${profit.length ? " + weekly profit" : ""} (${dateLabel})`;

  // ---- plain text ----
  const lines = [
    `Docketr daily summary, ${dateLabel}`,
    "",
    "LAST 24 HOURS",
    `New sign-ups: ${newSignups.length}${newSignups.length ? ` (${newSignups.join(", ")})` : ""}`,
    `Active people: ${activeDay}`,
    `Uploads: ${totals.uploadsDay} · Questions: ${totals.questionsDay}`,
    `Claude cost: ${money(totals.costDay)}`,
    "",
    "OVERALL",
    `Accounts: ${totals.users} · Paying: ${totals.paying}`,
    `Claude cost this month: ${money(totals.costMonth)}`,
    "",
    ...(profit.length ? [...profitText(profit), ""] : []),
    "PROBLEMS (failed uploads and questions)",
    ...(problemList.length ? problemList.map((p) => `- ${p.email} (${p.kind}${p.count > 1 ? ` x${p.count}` : ""}): ${p.message}`) : ["None."]),
    "",
    "NEW FEEDBACK",
    ...(newFeedback.length ? newFeedback.map((f) => `- ${f.email}: "${f.message}"`) : ["None."]),
    "",
    "NEEDS ATTENTION",
    ...(needAttention.length ? needAttention.map((r) => `- ${r.email}: ${r.flag}`) : ["Nothing today."]),
    "",
    "WHAT PEOPLE UPLOAD (this month)",
    ...(areas.length ? areas.map(([a, n]) => `- ${a}: ${n}`) : ["No uploads yet this month."]),
    "",
    "EVERYONE (24h uploads/questions · month uploads/questions · documents saved · credits · Claude cost)",
    ...rows.map(
      (r) =>
        `- ${r.email} [${r.plan}] joined ${r.signedUp}, last sign-in ${r.lastSignIn}, last active ${r.lastActive}: ${r.uploadsDay}/${r.questionsDay} · ${r.uploadsMonth}/${r.questionsMonth} · ${r.docsTotal} docs · ${r.credits}/${PLUS_CREDITS_PER_MONTH} · ${money(r.costMonth)}`,
    ),
  ];
  const text = lines.join("\n");

  // ---- HTML ----
  const td = "padding:6px 8px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top;";
  const th = td + "font-weight:600;border-bottom:2px solid #222;";
  const table = `<table style="border-collapse:collapse;font-size:13px;width:100%;">
<tr><th style="${th}">Person</th><th style="${th}">Plan</th><th style="${th}">Joined</th><th style="${th}">Last sign-in</th><th style="${th}">Last active</th><th style="${th}">Docs saved</th><th style="${th}">Problems 24h</th><th style="${th}">24h up / ask</th><th style="${th}">Month up / ask</th><th style="${th}">Credits</th><th style="${th}">Claude cost</th><th style="${th}">Flag</th></tr>
${rows
  .map(
    (r) =>
      `<tr><td style="${td}">${esc(r.email)}</td><td style="${td}">${esc(r.plan)}</td><td style="${td}">${r.signedUp}</td><td style="${td}">${r.lastSignIn}</td><td style="${td}">${r.lastActive}</td><td style="${td}">${r.docsTotal}</td><td style="${td}${r.problemsDay ? "color:#b3261e;" : ""}">${r.problemsDay}</td><td style="${td}">${r.uploadsDay} / ${r.questionsDay}</td><td style="${td}">${r.uploadsMonth} / ${r.questionsMonth}</td><td style="${td}">${r.credits}/${PLUS_CREDITS_PER_MONTH}</td><td style="${td}">${money(r.costMonth)}</td><td style="${td}${r.flag ? "color:#b3261e;" : ""}">${esc(r.flag)}</td></tr>`,
  )
  .join("\n")}
</table>`;
  const html = `<div style="font-family: Georgia, serif; color:#111; max-width:820px;">
<h2 style="margin:0 0 4px;">Docketr daily summary</h2><p style="margin:0 0 16px;color:#555;">${dateLabel}</p>
<h3 style="margin:16px 0 6px;">Last 24 hours</h3>
<p style="margin:0;">New sign-ups: <b>${newSignups.length}</b>${newSignups.length ? ` (${esc(newSignups.join(", "))})` : ""}<br>
Active people: <b>${activeDay}</b><br>Uploads: <b>${totals.uploadsDay}</b> · Questions: <b>${totals.questionsDay}</b><br>Claude cost: <b>${money(totals.costDay)}</b></p>
<h3 style="margin:16px 0 6px;">Overall</h3>
<p style="margin:0;">Accounts: <b>${totals.users}</b> · Paying: <b>${totals.paying}</b><br>Claude cost this month: <b>${money(totals.costMonth)}</b></p>
${profit.length ? profitHtml(profit) : ""}
<h3 style="margin:16px 0 6px;">Problems (failed uploads and questions)</h3>
${problemList.length ? `<ul style="margin:0;padding-left:18px;">${problemList.map((p) => `<li>${esc(p.email)} (${p.kind}${p.count > 1 ? ` ×${p.count}` : ""}): ${esc(p.message)}</li>`).join("")}</ul>` : `<p style="margin:0;">None.</p>`}
<h3 style="margin:16px 0 6px;">New feedback</h3>
${newFeedback.length ? `<ul style="margin:0;padding-left:18px;">${newFeedback.map((f) => `<li>${esc(f.email)}: “${esc(f.message)}”</li>`).join("")}</ul>` : `<p style="margin:0;">None.</p>`}
<h3 style="margin:16px 0 6px;">Needs attention</h3>
${needAttention.length ? `<ul style="margin:0;padding-left:18px;">${needAttention.map((r) => `<li>${esc(r.email)}: ${esc(r.flag)}</li>`).join("")}</ul>` : `<p style="margin:0;">Nothing today.</p>`}
<h3 style="margin:16px 0 6px;">What people upload (this month)</h3>
${areas.length ? `<p style="margin:0;">${areas.map(([a, n]) => `${esc(a)}: <b>${n}</b>`).join(" · ")}</p>` : `<p style="margin:0;">No uploads yet this month.</p>`}
<h3 style="margin:16px 0 6px;">Everyone</h3>
${table}
<p style="margin:16px 0 0;color:#777;font-size:12px;">Credits are Docketr credits (out of ${PLUS_CREDITS_PER_MONTH} a month). Claude cost is what Docketr really paid Anthropic. Only you get this email.</p>
</div>`;

  return { subject, html, text, rows, totals, newFeedback };
}
