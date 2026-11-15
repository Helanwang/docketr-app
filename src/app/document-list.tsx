"use client";

// "Your documents" on the Documents page: one clean list instead of a stack of boxes.
//  - Filter chips by life area (All, ID & immigration, Money & taxes, …) with counts.
//  - Date sections: Added today, This week, Earlier.
//  - Each row: name, one-liner, type and date on the right, and an upcoming deadline in blue.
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

function section(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.floor((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (diff <= 0) return "Added today";
  if (diff < 7) return "This week";
  return "Earlier";
}

const SECTIONS = ["Added today", "This week", "Earlier"];
const SOON_DAYS = 60; // only deadlines this close get the blue "Due in…"

function dueText(days: number) {
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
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
                    {d.next && d.next.days <= SOON_DAYS ? (
                      <span className="doclist-due">{dueText(d.next.days)}</span>
                    ) : d.next ? (
                      <span className="doclist-past">
                        Due {new Date(`${d.next.date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    ) : d.deadlines > 0 ? (
                      <span className="doclist-past">
                        {d.deadlines} past deadline{d.deadlines > 1 ? "s" : ""}
                      </span>
                    ) : null}
                    <span className="doclist-type">
                      {d.type} · {new Date(d.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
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
