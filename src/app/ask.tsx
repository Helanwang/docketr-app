"use client";

// Ask box: type a question, get an answer with the exact source lines under it.
import { useState } from "react";
import Link from "next/link";
import { Quote } from "./quote";

type Source = { doc_id: string; title: string; quote: string };
type Part = { text: string; sources: Source[] };

const EXAMPLES = ["When is my next deadline?", "How much was my deposit?", "What do I need to do this month?"];

export function Ask({ hasDocs }: { hasDocs: boolean }) {
  const [question, setQuestion] = useState("");
  const [parts, setParts] = useState<Part[] | null>(null);
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError("");
    setParts(null);
    setAsked(q);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      setParts(data.parts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
  }

  return (
    <section className="ask">
      <span className="box-label">ASK</span>
      <form
        className="ask-row"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={hasDocs ? "Ask about your documents…" : "Upload a document first"}
          disabled={!hasDocs || busy}
          maxLength={1000}
        />
        <button type="submit" disabled={!hasDocs || busy || !question.trim()}>
          {busy ? "…" : "Ask"}
        </button>
      </form>

      {hasDocs && !parts && !busy && !error && (
        <div className="ask-examples">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="chip"
              onClick={() => {
                setQuestion(ex);
                ask(ex);
              }}
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {busy && (
        <p className="reading">
          <span className="blink" /> Looking through your documents…
        </p>
      )}
      {error && <div className="box error">{error}</div>}

      {parts && (
        <div className="box answer">
          <span className="box-label">{asked.toUpperCase()}</span>
          {parts.map((p, i) => (
            <div key={i} className="answer-part">
              <p>{p.text}</p>
              {p.sources.map((s, j) => (
                <div key={j} className="source">
                  ↳ <Quote text={s.quote} /> ·{" "}
                  <Link href={`/documents/${s.doc_id}`} className="link">
                    {s.title}
                  </Link>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
