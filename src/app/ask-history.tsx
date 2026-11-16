"use client";

// The Ask tab with History on the left: your past questions in a list (newest first, grouped by
// day, with a search box), and the conversation on the right. Click a past question to read its
// saved answer and sources; "New question" goes back to asking. On a phone the list folds up.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ask } from "./ask";
import { AnswerView } from "./answer-view";
import { dropLeaks } from "@/lib/ask-clean";
import { DeleteQuestion } from "./history/delete-question";
import { SECTIONS, plain, section, tidyQuestion, when, type HistoryItem } from "./history/history-list";

export function AskWithHistory({ hasDocs, suggestions, items, note }: { hasDocs: boolean; suggestions: string[]; items: HistoryItem[]; note?: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false); // phones: the list is folded until opened

  // Wide screens always show the list.
  useEffect(() => {
    if (window.matchMedia("(min-width: 900px)").matches) setOpen(true);
  }, []);

  const prepared = useMemo(() => items.map((q) => ({ ...q, preview: plain(q.answer) })), [items]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? prepared.filter((q) => words.every((w) => `${q.question} ${q.preview}`.toLowerCase().includes(w))) : prepared;
  const current = prepared.find((q) => q.id === selected) ?? null; // a deleted question simply disappears

  return (
    <div className="askh">
      <details className="askh-side" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>HISTORY ({items.length})</summary>
        <div className="askh-body">
          <span className="box-label askh-title">HISTORY ({items.length})</span>
          <button type="button" className={`askh-new${current ? "" : " on"}`} onClick={() => setSelected(null)}>
            + New question
          </button>
          {items.length > 0 && (
            <input
              className="histlist-search"
              type="search"
              placeholder="Search your questions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search history"
            />
          )}
          {items.length === 0 && <p className="muted askh-empty">Your questions will show up here.</p>}
          {items.length > 0 && shown.length === 0 && <p className="muted askh-empty">Nothing matches that search.</p>}
          {SECTIONS.map((title) => {
            const rows = shown.filter((q) => section(q.createdAt) === title);
            if (rows.length === 0) return null;
            return (
              <div key={title} className="askh-group">
                <h3>{title}</h3>
                {rows.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`askh-item${q.id === selected ? " on" : ""}`}
                    onClick={() => setSelected(q.id)}
                  >
                    <span className="askh-q">{tidyQuestion(q.question)}</span>
                    <span className="askh-when">{when(q.createdAt)}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </details>

      <div className="askh-main">
        {note && <p className="askh-note">{note}</p>}
        {current ? (
          <section className="chat">
            <div className="chat-head">
              <span className="box-label">PAST QUESTION</span>
              <button type="button" className="link" onClick={() => setSelected(null)}>
                Ask something new
              </button>
            </div>
            <div className="box chat-turn">
              <div className="chat-q">{tidyQuestion(current.question)}</div>
              <AnswerView parts={dropLeaks(current.answer)} id={`h${current.id}`} question={current.question} />
              <div className="askh-foot">
                <span className="muted">
                  Asked {new Date(current.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </span>
                <DeleteQuestion id={current.id} />
              </div>
            </div>
          </section>
        ) : (
          <Ask hasDocs={hasDocs} suggestions={suggestions} onAnswered={() => router.refresh()} />
        )}
      </div>
    </div>
  );
}
