"use client";

// The Ask tab as a conversation: every question and answer stays on the page (each in its own
// box, newest at the bottom), the input is pinned at the bottom, suggestions come from the
// person's own documents, and progress is shown step by step.
// Each question is still answered on its own (no memory of earlier ones), and saved to History.
// The conversation survives switching tabs (kept in this browser tab's session storage).
import { useEffect, useRef, useState } from "react";
import { AnswerView, type Part } from "./answer-view";

type Turn = {
  id: string;
  question: string;
  parts: Part[] | null; // the finished, checked answer with sources
  error: string;
  live?: string; // the answer text as it's being written (before sources are attached)
  note?: string; // e.g. "Double-checked by a second model"
};

const STORE = "docketr-ask-conversation";
const SHOWN = 4; // suggestions visible at once
const ROTATE_MS = 7000; // a new set every 7 seconds
// Real progress from the server: 0 finding documents, 1 reading them, 2 writing, 3 double-checking.
const stepText = (step: number, docs: number) =>
  [
    "Finding the right documents…",
    `Reading ${docs > 1 ? `${docs} documents` : "the document"}…`,
    "Writing the answer…",
    "Double-checking with a second model…",
    "Adding sources…",
  ][step] ?? "Working…";

function load(): Turn[] {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Turn[]).filter((t) => t.parts || t.error) : [];
  } catch {
    return [];
  }
}

export function Ask({ hasDocs, suggestions, onAnswered }: { hasDocs: boolean; suggestions: string[]; onAnswered?: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [docCount, setDocCount] = useState(0);
  // Suggestions rotate: SHOWN at a time, a new set every ROTATE_MS, paused while hovered.
  const [offset, setOffset] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [fading, setFading] = useState(false);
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
    setStep(0);
    setDocCount(0);
    let parts: Part[] | null = null;
    let error = "";
    let note = "";
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, stream: true }),
      });
      if (!res.body) throw new Error("Something went wrong.");
      // Read the stream line by line: progress, then the text as it's written, then the final answer.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let live = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "status") {
            setStep(ev.step);
            if (ev.docs) setDocCount(ev.docs);
          } else if (ev.type === "text") {
            live += ev.delta;
            const shown = live;
            update((prev) => prev.map((t) => (t.id === id ? { ...t, live: shown } : t)));
          } else if (ev.type === "final") {
            if (ev.status >= 400) throw new Error(ev.data?.error ?? "Something went wrong.");
            parts = ev.data.parts;
            if (ev.data.rechecked) note = "Double-checked by a second model to make sure every number has a source.";
          }
        }
      }
      if (!parts) throw new Error("The answer was cut off. Try asking again.");
    } catch (e) {
      error = e instanceof Error ? e.message : "Something went wrong.";
    }
    update((prev) => prev.map((t) => (t.id === id ? { ...t, parts, error, note, live: undefined } : t)));
    setBusy(false);
    inputRef.current?.focus();
    if (parts) onAnswered?.(); // the answer is saved to History: let the History list pick it up
  }

  const empty = turns.length === 0;

  // The pool minus anything already asked in this conversation.
  const asked = new Set(turns.map((t) => t.question.toLowerCase()));
  const pool = suggestions.filter((q) => !asked.has(q.toLowerCase()));
  const shownSuggestions = pool.length <= SHOWN ? pool : Array.from({ length: SHOWN }, (_, i) => pool[(offset + i) % pool.length]);

  useEffect(() => {
    if (pool.length <= SHOWN || hovering || busy) return;
    const t = setInterval(() => {
      setFading(true);
      setTimeout(() => {
        setOffset((o) => (o + SHOWN) % pool.length);
        setFading(false);
      }, 250);
    }, ROTATE_MS);
    return () => clearInterval(t);
  }, [pool.length, hovering, busy]);

  // The grey hint in the input cycles through the pool too.
  const hint = pool.length ? `e.g. ${pool[(offset + SHOWN) % pool.length]}` : "Ask about your documents…";

  return (
    <section className={`chat ${empty ? "is-empty" : ""}`}>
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
            {t.note && <p className="chat-note">{t.note}</p>}
            {t.error && <p className="share-error">{t.error}</p>}
            {!t.parts && !t.error && t.live && (
              // The answer as it's being written; source numbers appear when it's finished.
              <p className="answer-text chat-live">
                {t.live.replace(/\*\*/g, "").replace(/(^|\n)[ \t]*[-*] /g, "$1• ")}
                <span className="chat-caret" aria-hidden />
              </p>
            )}
            {!t.parts && !t.error && !(t.live && step === 2) && (
              <p className="chat-progress">
                <span className="blink" aria-hidden /> {stepText(step, docCount)}
              </p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="chat-dock">
        {hasDocs && !busy && shownSuggestions.length > 0 && (
          <div
            className={`chat-suggestions ${fading ? "fading" : ""}`}
            onMouseEnter={() => setHovering(true)}
            onMouseLeave={() => setHovering(false)}
          >
            {shownSuggestions.map((s) => (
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
            placeholder={hasDocs ? hint : "Upload a document first"}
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
