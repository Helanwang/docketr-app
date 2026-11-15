"use client";

// The Ask tab as a conversation: every question and answer stays on the page (each in its own
// box, newest at the bottom), the input is pinned at the bottom, suggestions come from the
// person's own documents, and progress is shown step by step.
// Each question is still answered on its own (no memory of earlier ones), and saved to History.
// The conversation survives switching tabs (kept in this browser tab's session storage).
import { useEffect, useRef, useState } from "react";
import { AnswerView, type Part } from "./answer-view";

type Turn = { id: string; question: string; parts: Part[] | null; error: string };

const STORE = "docketr-ask-conversation";
const STEPS = ["Finding the right documents…", "Reading them…", "Writing the answer with sources…"];

function load(): Turn[] {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Turn[]).filter((t) => t.parts || t.error) : [];
  } catch {
    return [];
  }
}

export function Ask({ hasDocs, suggestions }: { hasDocs: boolean; suggestions: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Bring back this tab's conversation after switching tabs. Saving happens only when the
  // conversation actually changes (see `update` below), never on load, so it can't be wiped.
  useEffect(() => {
    const saved = load();
    if (saved.length) setTurns(saved);
  }, []);
  const update = (change: (prev: Turn[]) => Turn[]) =>
    setTurns((prev) => {
      const next = change(prev);
      try {
        sessionStorage.setItem(STORE, JSON.stringify(next.slice(-30)));
      } catch {
        /* storage blocked: the conversation just won't survive a tab switch */
      }
      return next;
    });

  // Keep the newest message in view.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  // Step-by-step progress while waiting (the steps are what really happens; timing is approximate).
  useEffect(() => {
    if (!busy) return;
    setStep(0);
    const a = setTimeout(() => setStep(1), 1500);
    const b = setTimeout(() => setStep(2), 4500);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [busy]);

  // The input grows with what you type (up to a few lines).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [question]);

  async function ask(q: string) {
    const text = q.trim();
    if (!text || busy) return;
    const id = `${Date.now()}`;
    setQuestion("");
    setBusy(true);
    update((prev) => [...prev, { id, question: text, parts: null, error: "" }]);
    let parts: Part[] | null = null;
    let error = "";
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      parts = data.parts;
    } catch (e) {
      error = e instanceof Error ? e.message : "Something went wrong.";
    }
    update((prev) => prev.map((t) => (t.id === id ? { ...t, parts, error } : t)));
    setBusy(false);
    inputRef.current?.focus();
  }

  const empty = turns.length === 0;

  return (
    <section className={`chat ${empty ? "is-empty" : ""}`}>
      {empty && (
        <div className="chat-hello">
          <h1>
            Ask anything about <em>your papers.</em>
          </h1>
          <p className="sub">Every answer comes with the exact line it came from.</p>
        </div>
      )}

      {!empty && (
        <div className="chat-head">
          <span className="box-label">CONVERSATION</span>
          <button type="button" className="link" onClick={() => update(() => [])} disabled={busy}>
            New conversation
          </button>
        </div>
      )}

      <div className="chat-thread">
        {turns.map((t) => (
          <div key={t.id} className="box chat-turn">
            <div className="chat-q">{t.question}</div>
            {t.parts && <AnswerView parts={t.parts} id={`c${t.id}`} question={t.question} />}
            {t.error && <p className="share-error">{t.error}</p>}
            {!t.parts && !t.error && (
              <p className="chat-progress">
                <span className="blink" aria-hidden /> {STEPS[step]}
              </p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="chat-dock">
        {hasDocs && !busy && (empty || turns.length < 2) && suggestions.length > 0 && (
          <div className="chat-suggestions">
            {suggestions.map((s) => (
              <button key={s} type="button" className="chip" onClick={() => ask(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(question);
              }
            }}
            placeholder={hasDocs ? "Ask about your documents…" : "Upload a document first"}
            disabled={!hasDocs || busy}
            maxLength={1000}
            aria-label="Your question"
          />
          <button type="submit" disabled={!hasDocs || busy || !question.trim()}>
            {busy ? "…" : "Ask"}
          </button>
        </form>
        <p className="chat-fine">Only you see your documents. Enter to send, Shift+Enter for a new line.</p>
      </div>
    </section>
  );
}
