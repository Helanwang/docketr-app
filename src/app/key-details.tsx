// The details Docketr found in one document, laid out to be easy to scan:
//  1. "At a glance": the 3–4 facts that matter most (deadlines first, then amounts and ID
//     numbers), big and clear. Deadlines say how far away they are.
//  2. Everything else, grouped under plain headings as label → value rows.
// One font throughout. Click or tap a row to see the exact line it came from; on a computer a small
// "Source" hint appears on hover (Helan, 2026-11-17: no "Source" link under every row).
import type { ReactNode } from "react";
import type { DetailItem } from "./detail";
import { TodoCheck, TodoSnooze } from "./todo-actions";

// Details are grouped by topic, not by data type (Helan, 2026-11-18), with simple rules so old
// documents need no new Claude call. First matching topic wins; anything left goes to "Details".
type Topic = "todo" | "money" | "ids" | "dates" | "details" | "contacts";
const TOPICS: { key: Topic; title: string }[] = [
  { key: "todo", title: "To do" },
  { key: "money", title: "Money" },
  { key: "ids", title: "IDs & numbers" },
  { key: "dates", title: "Dates" },
  { key: "details", title: "Details" },
  { key: "contacts", title: "Contacts" },
];
const CONTACT = /phone|\btel\b|\btdd\b|fax|e-?mail|contact|address|signed by|sender|website|recipient|landlord|issued by|issuer/i;
const MONEY = /\b(pay|paid|payments?|salary|wages?|fees?|cost|price|rent|deposit|balance|principal|tuition|refund|interest|amount|awards?|grants?|scholarships?|rate|proceeds|compensation)\b/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
function topicOf(d: DetailItem): Topic {
  if (d.kind === "deadline") return "todo";
  if (CONTACT.test(d.label) || EMAIL.test(d.value) || (d.kind === "name" && PHONE.test(d.value))) return "contacts";
  if (d.kind === "name" && d.value.replace(/\D/g, "").length >= 4 && ID_LABEL.test(d.label)) return "ids";
  if (d.kind === "date") return "dates";
  if (d.kind === "amount" || MONEY.test(d.label)) return "money";
  return "details";
}

// Phone numbers and emails become links: tap to call or write. (A tap also shows the source line.)
function linkify(text: string) {
  const re = new RegExp(`(${EMAIL.source})|(${PHONE.source})`, "g");
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const href = m[1] ? `mailto:${m[1]}` : `tel:${m[0].replace(/[^\d+]/g, "")}`;
    out.push(<a key={i} href={href} className="link">{m[0]}</a>);
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// "HELAN WANG" → "Helan Wang". Values with digits (IDs, codes, addresses with numbers) or
// short acronyms stay exactly as written.
function tidy(value: string) {
  const v = value.trim();
  if (/[a-z]/.test(v) || /\d/.test(v) || v.length <= 4) return v;
  return v.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const due = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(due.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

function whenLabel(days: number | null) {
  if (days === null) return null;
  if (days < 0) return { text: days === -1 ? "Passed yesterday" : `Passed ${-days} days ago`, tone: "past" };
  if (days === 0) return { text: "Today", tone: "soon" };
  if (days === 1) return { text: "Tomorrow", tone: "soon" };
  return { text: `In ${days} days`, tone: days <= 14 ? "soon" : "later" };
}

// The few facts worth a glance, shown as one short strip (Helan, 2026-11-18: no big boxes,
// no sentences). Upcoming deadlines first (soonest first); if none, the most recent passed one;
// then the main amounts, real ID numbers, and short plain facts like "20 hours".
// Anything that can't be said in a few words stays in the list below instead.
const ID_LABEL = /\b(id|ids|number|no\.?|#|receipt|case|account|a-number|alien|policy|dln|ssn|tin|fin|student id)\b/i;
const NOT_KEY = /phone|tel\b|tdd|fax|address|zip|website|email|contact|signed|sender|name/i;
const SHORT = 24;
function pickKeyFacts(details: DetailItem[], isDone: (d: DetailItem) => boolean = () => false) {
  const short = (d: DetailItem) => stripValue(d).length <= SHORT;
  // A to-do already ticked off isn't worth a glance any more.
  const deadlines = details.filter((d) => d.kind === "deadline" && short(d) && !isDone(d));
  const upcoming = deadlines
    .filter((d) => (daysUntil(d.date_iso) ?? -1) >= 0)
    .sort((a, b) => (daysUntil(a.date_iso) ?? 0) - (daysUntil(b.date_iso) ?? 0));
  const past = deadlines
    .filter((d) => d.date_iso && !upcoming.includes(d))
    .sort((a, b) => (daysUntil(b.date_iso) ?? -1e9) - (daysUntil(a.date_iso) ?? -1e9)); // most recent first
  // Biggest amounts first: "$38,745 loan" matters more than "$0.87 credit".
  const size = (v: string) => Number((v.match(/\d[\d,]*(?:\.\d+)?/)?.[0] ?? "0").replace(/,/g, ""));
  const amounts = details
    .filter((d) => d.kind === "amount" && !NOT_KEY.test(d.label) && short(d))
    .sort((a, b) => size(b.value) - size(a.value));
  const ids = details.filter((d) => d.kind === "name" && d.value.replace(/\D/g, "").length >= 6 && ID_LABEL.test(d.label) && !NOT_KEY.test(d.label) && short(d));
  const plain = details.filter((d) => d.kind === "other" && !NOT_KEY.test(d.label) && stripValue(d).length <= 16);
  const picked: DetailItem[] = [];
  const order = [...upcoming.slice(0, 2), ...(upcoming.length ? [] : past.slice(0, 1)), ...amounts.slice(0, 2), ...ids.slice(0, 2), ...plain.slice(0, 2)];
  for (const d of order) {
    if (picked.length >= 4) break;
    if (!picked.includes(d)) picked.push(d);
  }
  return picked;
}

// The strip stays short: a long deadline sentence shows as its date ("Dec 15, 2025").
function stripValue(d: DetailItem) {
  const v = tidy(d.value);
  if (v.length <= 32 || !d.date_iso) return v;
  const date = new Date(`${d.date_iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? v : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}


// Done / snoozed state per detail index, from deadline_status (shared with the Reminders tab).
export type TodoState = Map<number, { status: "done" | "snoozed"; snoozedUntil: string | null }>;

// `plain`: no key-facts strip, just the list (used for a share of a few picked details).
export function KeyDetails({ details, docId, todo, plain }: { details: DetailItem[]; docId?: string; todo?: TodoState; plain?: boolean }) {
  if (details.length === 0) {
    return (
      <div className="box">
        <span className="box-label">KEY DETAILS</span>
        <p className="muted">No details found in this document.</p>
      </div>
    );
  }
  const key = plain ? [] : pickKeyFacts(details, (d) => todo?.get(details.indexOf(d))?.status === "done");

  return (
    <div className="kd">
      {key.length > 0 && (
        <div className="kd-strip" data-n={key.length}>
          {key.map((d, i) => {
            const when = d.kind === "deadline" ? whenLabel(daysUntil(d.date_iso)) : null;
            const source = d.source_line?.replace(/\s+/g, " ").trim();
            const full = tidy(d.value);
            const body = (
              <>
                <span className="kd-fact-label">{d.label}</span>
                <span className="kd-fact-value">{stripValue(d)}</span>
                {when && <span className={`kd-when ${when.tone}`}>{when.text}</span>}
              </>
            );
            if (!source) return <div key={i} className="kd-fact">{body}</div>;
            // Click a fact to see the line it came from, like the rows below (Helan, 2026-11-18:
            // strip facts aren't repeated in the list, so the source lives here).
            return (
              <details key={i} className="kd-fact kd-fact-item">
                <summary>{body}</summary>
                {full !== stripValue(d) && <span className="kd-fact-full">{full}</span>}
                <q className="kd-quote kd-fact-quote">{source}</q>
              </details>
            );
          })}
        </div>
      )}

      <div className="box kd-all">
        {/* No "All details" heading: the topic headings label everything (Helan, 2026-11-18). */}
        {TOPICS.map(({ key: topic, title }) => {
          // Facts already in the strip above aren't repeated here (Helan, 2026-11-18), except
          // deadlines: every to-do stays in the To do checklist. Done ones sink to the bottom.
          const stateOf = (d: DetailItem) => todo?.get(details.indexOf(d));
          const isDone = (d: DetailItem) => stateOf(d)?.status === "done";
          const rows = details
            .filter((d) => topicOf(d) === topic && (topic === "todo" || !key.includes(d)))
            .sort((a, b) => (topic === "todo" ? Number(isDone(a)) - Number(isDone(b)) : 0));
          if (rows.length === 0) return null;
          return (
            <section key={topic} className="kd-group">
              <h3>{title}</h3>
              {rows.map((d, i) => {
                const when = d.kind === "deadline" ? whenLabel(daysUntil(d.date_iso)) : null;
                const source = d.source_line?.replace(/\s+/g, " ").trim();
                const index = details.indexOf(d);
                const st = stateOf(d);
                const done = st?.status === "done";
                const snoozed = st?.status === "snoozed" && !!st.snoozedUntil && st.snoozedUntil >= new Date().toISOString().slice(0, 10);
                const check = topic === "todo" && docId;
                const dated = !!d.date_iso && (daysUntil(d.date_iso) ?? -1) >= 0;
                const row = (
                  <>
                    <span className={`kd-label${check ? " kd-todo" : ""}`}>
                      {check && <TodoCheck docId={docId} index={index} done={done} label={d.label} />}
                      {d.label}
                    </span>
                    <div className="kd-right">
                      <span className="kd-value">
                        {linkify(tidy(d.value))}
                        {when && !done && !snoozed && <span className={`kd-when ${when.tone}`}>{when.text}</span>}
                        {snoozed && <span className="kd-when later">Snoozed to {st!.snoozedUntil}</span>}
                        {source && <span className="kd-hint">Source</span>}
                      </span>
                    </div>
                  </>
                );
                const cls = done ? " is-done" : "";
                if (!source) return <div key={i} className={`kd-row${cls}`}>{row}</div>;
                return (
                  <details key={i} className={`kd-item${cls}`}>
                    <summary className="kd-row">{row}</summary>
                    <q className="kd-quote">{source}</q>
                    {check && dated && !done && <TodoSnooze docId={docId} index={index} snoozed={snoozed} />}
                  </details>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
