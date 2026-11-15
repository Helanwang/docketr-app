"use client";

// History as one clean list: a search box, date sections (Today, Yesterday, This week, Earlier),
// and rows with the question, a one-line preview of the answer, the time and the number of
// sources. Clicking a row opens the full answer in place (with Share and Delete).
import { useMemo, useState } from "react";
import { AnswerView, type Part } from "../answer-view";
import { DeleteQuestion } from "./delete-question";

export type HistoryItem = { id: string; question: string; answer: Part[]; createdAt: string };

export const SECTIONS = ["Today", "Yesterday", "This week", "Earlier"];

export function section(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "This week";
  return "Earlier";
}

export function when(iso: string) {
  const d = new Date(iso);
  const s = section(iso);
  if (s === "Today" || s === "Yesterday") return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Plain text of an answer: no **bold** markers, bullets joined into one line.
export const plain = (parts: Part[]) =>
  parts
    .map((p) => p.text)
    .join("")
    .replace(/\*\*/g, "")
    .replace(/(^|\n)\s*[-*•] /g, "$1")
    .replace(/\s+/g, " ")
    .trim();

// "what is my gym fee" → "What is my gym fee?"
export const tidyQuestion = (q: string) => {
  const t = q.trim();
  const capped = t.charAt(0).toUpperCase() + t.slice(1);
  return /[?.!]$/.test(capped) ? capped : `${capped}?`;
};

export function HistoryList({ items }: { items: HistoryItem[] }) {
  const [query, setQuery] = useState("");
  // Several questions can be open at once; each stays open until you close it.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const prepared = useMemo(
    () =>
      items.map((q) => {
        const sources = new Set(q.answer.flatMap((p) => p.sources.map((s) => `${s.doc_id}::${s.quote}`))).size;
        return { ...q, preview: plain(q.answer), sources };
      }),
    [items],
  );

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length
    ? prepared.filter((q) => words.every((w) => `${q.question} ${q.preview}`.toLowerCase().includes(w)))
    : prepared;

  return (
    <section className="results histlist">
      <span className="box-label">HISTORY ({items.length})</span>
      <input
        className="histlist-search"
        type="search"
        placeholder="Search your questions and answers"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search history"
      />

      {shown.length === 0 && <p className="muted">{items.length === 0 ? "No questions yet. Ask one in the Ask tab." : "Nothing matches that search."}</p>}

      {shown.length > 0 && (
        <div className="histlist-box">
          {SECTIONS.map((title) => {
            const rows = shown.filter((q) => section(q.createdAt) === title);
            if (rows.length === 0) return null;
            return (
              <div key={title} className="histlist-section">
                <h3>{title}</h3>
                {rows.map((q) => {
                  const isOpen = open.has(q.id);
                  return (
                    <div key={q.id} className={`box histlist-item ${isOpen ? "open" : ""}`}>
                      <button
                        type="button"
                        className="histlist-row"
                        aria-expanded={isOpen}
                        onClick={() => toggle(q.id)}
                      >
                        <span className="histlist-main">
                          <strong>{tidyQuestion(q.question)}</strong>
                          {!isOpen && <span className="histlist-preview">{q.preview}</span>}
                        </span>
                        <span className="histlist-meta">
                          <span>{when(q.createdAt)}</span>
                          {q.sources > 0 && (
                            <span>
                              {q.sources} source{q.sources > 1 ? "s" : ""}
                            </span>
                          )}
                          <span className="histlist-toggle">{isOpen ? "Close ▴" : "▾"}</span>
                        </span>
                      </button>
                      {isOpen && (
                        <div className="histlist-body">
                          <AnswerView parts={q.answer} id={`h${q.id}`} question={q.question} />
                          <DeleteQuestion id={q.id} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
