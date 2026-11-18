// The details Docketr found in one document, laid out to be easy to scan:
//  1. "At a glance": the 3–4 facts that matter most (deadlines first, then amounts and ID
//     numbers), big and clear. Deadlines say how far away they are.
//  2. Everything else, grouped under plain headings as label → value rows.
// One font throughout. Click or tap a row to see the exact line it came from; on a computer a small
// "Source" hint appears on hover (Helan, 2026-11-17: no "Source" link under every row).
import type { ReactNode } from "react";
import type { DetailItem } from "./detail";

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
function pickKeyFacts(details: DetailItem[]) {
  const short = (d: DetailItem) => stripValue(d).length <= SHORT;
  const deadlines = details.filter((d) => d.kind === "deadline" && short(d));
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


export function KeyDetails({ details }: { details: DetailItem[] }) {
  if (details.length === 0) {
    return (
      <div className="box">
        <span className="box-label">KEY DETAILS</span>
        <p className="muted">No details found in this document.</p>
      </div>
    );
  }
  const key = pickKeyFacts(details);

  return (
    <div className="kd">
      {key.length > 0 && (
        <div className="kd-strip" data-n={key.length}>
          {key.map((d, i) => {
            const when = d.kind === "deadline" ? whenLabel(daysUntil(d.date_iso)) : null;
            return (
              <div key={i} className="kd-fact">
                <span className="kd-fact-label">{d.label}</span>
                <span className="kd-fact-value">{stripValue(d)}</span>
                {when && <span className={`kd-when ${when.tone}`}>{when.text}</span>}
              </div>
            );
          })}
        </div>
      )}

      <div className="box kd-all">
        {/* No "All details" heading: the topic headings label everything (Helan, 2026-11-18). */}
        {TOPICS.map(({ key: topic, title }) => {
          const rows = details.filter((d) => topicOf(d) === topic);
          if (rows.length === 0) return null;
          return (
            <section key={topic} className="kd-group">
              <h3>{title}</h3>
              {rows.map((d, i) => {
                const when = d.kind === "deadline" ? whenLabel(daysUntil(d.date_iso)) : null;
                const source = d.source_line?.replace(/\s+/g, " ").trim();
                const row = (
                  <>
                    <span className="kd-label">{d.label}</span>
                    <div className="kd-right">
                      <span className="kd-value">
                        {linkify(tidy(d.value))}
                        {when && <span className={`kd-when ${when.tone}`}>{when.text}</span>}
                        {source && <span className="kd-hint">Source</span>}
                      </span>
                    </div>
                  </>
                );
                if (!source) return <div key={i} className="kd-row">{row}</div>;
                return (
                  <details key={i} className="kd-item">
                    <summary className="kd-row">{row}</summary>
                    <q className="kd-quote">{source}</q>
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
