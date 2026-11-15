"use client";

// Shows an answer as one clean block of text with small numbers (¹ ²) after the parts
// that came from a document, then a numbered Sources list underneath.
// Used by the Ask tab and the History tab. Takes the same "parts" saved in History,
// so old answers show the new way too.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Quote } from "./quote";
import { SourcePreview, type PreviewTarget } from "./source-preview";
import { CheckPopover, type CheckTarget } from "./check-popover";
import { ShareButton } from "./share-button";

export type Source = { doc_id: string; title: string; quote: string };

// The "Check original" page for a quote: the real file with the quote highlighted on it.
export const checkHref = (docId: string, quote: string) =>
  `/documents/${docId}/check?q=${encodeURIComponent(quote.replace(/\s+/g, " ").trim().slice(0, 600))}`;
export type Part = { text: string; sources: Source[] };

export function AnswerView({ parts, id = "a", question }: { parts: Part[]; id?: string; question?: string }) {
  // Hover preview of a source (see source-preview.tsx). Small delays so it doesn't flicker
  // while the mouse moves from a number to the panel.
  const [preview, setPreview] = useState<(PreviewTarget & { n: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  const show = (n: number, el: HTMLElement) => {
    cancel();
    const s = list[n - 1];
    const rect = el.getBoundingClientRect();
    timer.current = setTimeout(() => setPreview({ n, docId: s.doc_id, quote: s.quote, rect }), 150);
  };
  const hide = () => {
    cancel();
    timer.current = setTimeout(() => setPreview(null), 250);
  };
  // Tap (phones): toggle instead of hover.
  const toggle = (n: number, el: HTMLElement) => {
    cancel();
    if (preview?.n === n) setPreview(null);
    else {
      const s = list[n - 1];
      setPreview({ n, docId: s.doc_id, quote: s.quote, rect: el.getBoundingClientRect() });
    }
  };
  // Close on scroll or Escape, since the panel is pinned to where the number was.
  useEffect(() => {
    if (!preview) return;
    const close = () => setPreview(null);
    // Scrolling inside the panel (including its own jump to the highlight) doesn't count.
    const onScroll = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".src-preview")) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("keydown", onKey);
    };
  }, [preview]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Hover popup for "Check original" (the real page with the quote highlighted).
  // Opening it closes the text preview, so only one popup shows at a time.
  const [check, setCheck] = useState<CheckTarget | null>(null);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelCheck = () => clearTimeout(checkTimer.current);
  const showCheck = (s: Source, el: HTMLElement) => {
    cancelCheck();
    cancel();
    setPreview(null);
    const rect = el.getBoundingClientRect();
    checkTimer.current = setTimeout(() => setCheck({ docId: s.doc_id, quote: s.quote, rect }), 200);
  };
  const hideCheck = () => {
    cancelCheck();
    checkTimer.current = setTimeout(() => setCheck(null), 250);
  };
  useEffect(() => {
    if (!check) return;
    const onScroll = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".check-pop")) return;
      setCheck(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCheck(null);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("keydown", onKey);
    };
  }, [check]);
  useEffect(() => () => clearTimeout(checkTimer.current), []);

  // Number each distinct quote once, in the order it first appears.
  const list: Source[] = [];
  const numberOf = (s: Source) => {
    const key = `${s.doc_id}::${s.quote.replace(/\s+/g, " ").trim()}`;
    let i = list.findIndex((x) => `${x.doc_id}::${x.quote.replace(/\s+/g, " ").trim()}` === key);
    if (i === -1) {
      list.push(s);
      i = list.length - 1;
    }
    return i + 1;
  };
  const marks = parts.map((p) => [...new Set(p.sources.map(numberOf))]);

  // Light formatting: **bold** (which can start in one piece and end in the next)
  // and "- " at the start of a line shown as a bullet.
  // Also: when a sentence with a source number ends, start the next sentence on a new line,
  // so each fact sits on its own line instead of running into the next one.
  let bold = false;
  const pretty = parts.map((p, i) => {
    let text = p.text;
    const prev = parts[i - 1];
    if (
      prev &&
      marks[i - 1].length > 0 &&
      /[.!?]["”']?\s*$/.test(prev.text) && // previous piece ended a sentence
      !/^\s*\n/.test(text) && // not already on a new line
      !/^\s*[.,;:!?)]/.test(text) // never push stray punctuation onto its own line
    ) {
      text = "\n" + text.replace(/^[ \t]+/, "");
    }
    return text
      .replace(/(^|\n)[ \t]*[-*] /g, "$1• ")
      .split("**")
      .map((chunk, k) => {
        if (k > 0) bold = !bold;
        return { chunk, bold };
      });
  });

  return (
    <div className="answer-view">
      <p className="answer-text">
        {parts.map((p, i) => (
          <span key={i}>
            {pretty[i].map((c, k) => (c.bold ? <strong key={k}>{c.chunk}</strong> : <span key={k}>{c.chunk}</span>))}
            {marks[i].map((n) => (
              <a
                key={n}
                href={`#${id}-src-${n}`}
                className={`cite ${preview?.n === n ? "on" : ""}`}
                aria-label={`Source ${n}: ${list[n - 1].title}`}
                onMouseEnter={(e) => show(n, e.currentTarget)}
                onMouseLeave={hide}
              >
                {n}
              </a>
            ))}
          </span>
        ))}
      </p>

      {list.length > 0 && (
        <div className="sources" aria-label="Sources">
          <span className="sources-label">SOURCES</span>
          {/* Grouped by document: the name once, then that document's numbered quotes. */}
          {[...new Set(list.map((s) => s.doc_id))].map((docId) => {
            const inDoc = list.map((s, i) => ({ s, n: i + 1 })).filter((x) => x.s.doc_id === docId);
            return (
              <div key={docId} className="source-group">
                <Link href={`/documents/${docId}`} className="sources-doc">
                  {inDoc[0].s.title}
                </Link>
                <ol className="source-items">
                  {inDoc.map(({ s, n }) => (
                    <li
                      key={n}
                      id={`${id}-src-${n}`}
                      className={preview?.n === n ? "on" : ""}
                      onMouseEnter={(e) => show(n, e.currentTarget)}
                      onMouseLeave={hide}
                    >
                      <button
                        type="button"
                        className="sources-num"
                        aria-label={`Preview source ${n}`}
                        onClick={(e) => toggle(n, e.currentTarget.parentElement as HTMLElement)}
                      >
                        {n}
                      </button>
                      <div>
                        <div className="source">
                          <Quote text={s.quote} />
                        </div>
                        <Link
                          href={checkHref(s.doc_id, s.quote)}
                          className="check-link"
                          onMouseEnter={(e) => showCheck(s, e.currentTarget)}
                          onMouseLeave={hideCheck}
                        >
                          Check original ↗
                        </Link>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}

      {question && (
        <div className="share-slot">
          <ShareButton target={{ kind: "answer", question, parts }} />
        </div>
      )}

      {preview && !check && <SourcePreview target={preview} onEnter={cancel} onLeave={hide} />}
      {check && <CheckPopover target={check} onEnter={cancelCheck} onLeave={hideCheck} />}
    </div>
  );
}
