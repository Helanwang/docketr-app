"use client";

// "Your documents" on the Documents page: one clean list instead of a stack of boxes.
//  - Filter chips by life area (All, ID & immigration, Money & taxes, …) with counts.
//  - Date sections (Added today, yesterday, this week, earlier), no type labels (Helan, 2026-11-15).
//  - Each row: name, one-liner, and the date and time it was added on the right.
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

// Date sections, newest first.
const SECTIONS = ["Added today", "Added yesterday", "Added this week", "Added earlier"];
function section(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (diff <= 0) return SECTIONS[0];
  if (diff === 1) return SECTIONS[1];
  if (diff < 7) return SECTIONS[2];
  return SECTIONS[3];
}

// "Nov 15, 2026 · 1:20 AM": when the document was added.
function added(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
}

export function DocumentList({ docs }: { docs: ListDoc[] }) {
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
      <span className="box-label">YOUR DOCUMENTS ({docs.length})</span>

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
              {name} <span>{count}</span>
            </button>
          ))}
        </div>
      )}

      <div className="box doclist-box">
        {SECTIONS.map((title) => {
          const rows = shown.filter((d) => section(d.createdAt) === title);
          if (rows.length === 0) return null;
          return (
            <div key={title} className="doclist-section">
              <h3>{title}</h3>
              {rows.map((d) => (
                <Link key={d.id} href={`/documents/${d.id}`} className="doclist-row">
                  <span className="doclist-main">
                    <strong>{d.name}</strong>
                    <span className="doclist-line">{d.line}</span>
                  </span>
                  <span className="doclist-meta">
                    <span className="doclist-type">{added(d.createdAt)}</span>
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
