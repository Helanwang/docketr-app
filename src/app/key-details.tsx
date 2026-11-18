// The details Docketr found in one document, laid out to be easy to scan:
//  1. "At a glance": the 3–4 facts that matter most (deadlines first, then amounts and ID
//     numbers), big and clear. Deadlines say how far away they are.
//  2. Everything else, grouped under plain headings as label → value rows.
// One font throughout. Click or tap a row to see the exact line it came from; on a computer a small
// "Source" hint appears on hover (Helan, 2026-11-17: no "Source" link under every row).
import type { DetailItem } from "./detail";

const GROUPS: { kind: DetailItem["kind"]; title: string }[] = [
  { kind: "deadline", title: "Deadlines" },
  { kind: "date", title: "Dates" },
  { kind: "amount", title: "Amounts" },
  { kind: "name", title: "Names & numbers" },
  { kind: "other", title: "Other" },
];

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

// The few facts worth showing big: upcoming deadlines first (soonest first); if none, the most
// recent passed deadline; then the main amounts and real ID numbers (not phone numbers or addresses).
const ID_LABEL = /\b(id|ids|number|no\.?|#|receipt|case|account|a-number|alien|policy|dln|ssn|student id)\b/i;
const NOT_KEY = /phone|tel\b|tdd|fax|address|zip|website|email/i;
function pickKeyFacts(details: DetailItem[]) {
  const deadlines = details.filter((d) => d.kind === "deadline");
  const upcoming = deadlines
    .filter((d) => (daysUntil(d.date_iso) ?? -1) >= 0)
    .sort((a, b) => (daysUntil(a.date_iso) ?? 0) - (daysUntil(b.date_iso) ?? 0));
  const past = deadlines
    .filter((d) => !upcoming.includes(d))
    .sort((a, b) => (daysUntil(b.date_iso) ?? -1e9) - (daysUntil(a.date_iso) ?? -1e9)); // most recent first
  // Biggest amounts first: "$38,745 loan" matters more than "$0.87 credit".
  const size = (v: string) => Number((v.match(/\d[\d,]*(?:\.\d+)?/)?.[0] ?? "0").replace(/,/g, ""));
  const amounts = details
    .filter((d) => d.kind === "amount" && !NOT_KEY.test(d.label))
    .sort((a, b) => size(b.value) - size(a.value));
  const ids = details.filter((d) => d.kind === "name" && d.value.replace(/\D/g, "").length >= 6 && ID_LABEL.test(d.label) && !NOT_KEY.test(d.label));
  const picked: DetailItem[] = [];
  const order = [...upcoming.slice(0, 2), ...(upcoming.length ? [] : past.slice(0, 1)), ...amounts.slice(0, 2), ...ids.slice(0, 2)];
  for (const d of order) {
    if (picked.length >= 4) break;
    if (!picked.includes(d)) picked.push(d);
  }
  return picked;
}

// Tiles stay short: a long deadline sentence shows as its date ("Dec 15, 2025").
function tileValue(d: DetailItem) {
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
        <div className="box kd-glance">
          <span className="box-label">AT A GLANCE</span>
          <div className="kd-tiles">
            {key.map((d, i) => {
              const when = d.kind === "deadline" ? whenLabel(daysUntil(d.date_iso)) : null;
              return (
                <div key={i} className={`kd-tile ${d.kind === "deadline" ? "is-deadline" : ""}`}>
                  <span className="kd-tile-label">{d.label}</span>
                  <span className="kd-tile-value">{tileValue(d)}</span>
                  {when && <span className={`kd-when ${when.tone}`}>{when.text}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="box kd-all">
        <span className="box-label">ALL DETAILS ({details.length})</span>
        {GROUPS.map(({ kind, title }) => {
          const rows = details.filter((d) => d.kind === kind);
          if (rows.length === 0) return null;
          return (
            <section key={kind} className="kd-group">
              <h3>{title}</h3>
              {rows.map((d, i) => {
                const when = kind === "deadline" ? whenLabel(daysUntil(d.date_iso)) : null;
                const source = d.source_line?.replace(/\s+/g, " ").trim();
                const row = (
                  <>
                    <span className="kd-label">{d.label}</span>
                    <div className="kd-right">
                      <span className="kd-value">
                        {tidy(d.value)}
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
