"use client";

// "Your documents" on the Documents page: one clean list instead of a stack of boxes.
//  - Filter chips by life area (All, ID, Immigration, Money, Taxes, …) with counts.
//  - One section per day added (Today, Yesterday, Nov 15, 2026…), no type labels.
//  - Each row: name, one-liner, and the time it was added on the right.
import { useMemo, useState } from "react";
import Link from "next/link";

export type ListDoc = {
  id: string;
  name: string;
  line: string; // one-liner or summary
  type: string;
  createdAt: string;
  area: string | null;
  next: { label: string; days: number; date: string } | null; // soonest upcoming deadline
  deadlines: number;
};

// One section per day the documents were added: "Today", "Yesterday", then the date
// ("Nov 15, 2026"), newest first (Helan, 2026-11-17).
function dayTitle(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Groups documents (already newest first) by day, keeping their order.
function byDay(docs: ListDoc[]) {
  const groups: { title: string; rows: ListDoc[] }[] = [];
  for (const d of docs) {
    const title = dayTitle(d.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.rows.push(d);
    else groups.push({ title, rows: [d] });
  }
  return groups;
}

// Names are saved as "2025-08 Nevada DMV Interim License"; the list shows them without the
// date in front, so each row has one date, not two (Helan, 2026-11-17). The date stays in the
// saved name, the folders and the document page.
function plainName(name: string) {
  return name.replace(/^\d{4}(-\d{2}){0,2}\s+/, "") || name;
}

// "1:20 AM": the time it was added (the day is the section title).
function addedTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function DocumentList({ docs, switcher }: { docs: ListDoc[]; switcher?: React.ReactNode }) {
  const [area, setArea] = useState<string>("All");

  const areas = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of docs) if (d.area) counts.set(d.area, (counts.get(d.area) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [docs]);

  const shown = area === "All" ? docs : docs.filter((d) => d.area === area);

  if (docs.length === 0) {
    return (
      <section className="results">
        <span className="box-label">YOUR DOCUMENTS (0)</span>
        <p className="muted">Nothing saved yet. Upload your first paper above.</p>
      </section>
    );
  }

  return (
    <section className="results doclist">
      <div className="list-head">
        <span className="box-label">YOUR DOCUMENTS ({docs.length})</span>
        {switcher}
      </div>

      {areas.length > 1 && (
        <div className="doclist-chips" role="tablist" aria-label="Filter by area">
          {[["All", docs.length] as [string, number], ...areas].map(([name, count]) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={area === name}
              className={area === name ? "on" : ""}
              onClick={() => setArea(name)}
            >
              {/* "All" has no count: the heading already shows the total (Helan, 2026-11-18). */}
              {name}{name !== "All" && <> <span>{count}</span></>}
            </button>
          ))}
        </div>
      )}

      <div className="box doclist-box">
        {byDay(shown).map(({ title, rows }) => {
          return (
            <div key={title} className="doclist-section">
              <h3>{title}</h3>
              {rows.map((d) => (
                <Link key={d.id} href={`/documents/${d.id}`} className="doclist-row">
                  <span className="doclist-main">
                    <strong>{plainName(d.name)}</strong>
                    <span className="doclist-line">{d.line}</span>
                  </span>
                  <span className="doclist-meta">
                    <span className="doclist-type">{addedTime(d.createdAt)}</span>
                  </span>
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
