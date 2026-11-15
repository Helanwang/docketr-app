"use client";

// Shows an answer as one clean block of text with small numbers (¹ ²) after the parts
// that came from a document, then a numbered Sources list underneath.
// Used by the Ask tab and the History tab. Takes the same "parts" saved in History,
// so old answers show the new way too.
import Link from "next/link";
import { Quote } from "./quote";

export type Source = { doc_id: string; title: string; quote: string };
export type Part = { text: string; sources: Source[] };

export function AnswerView({ parts, id = "a" }: { parts: Part[]; id?: string }) {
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
              <a key={n} href={`#${id}-src-${n}`} className="cite" title={list[n - 1].title}>
                {n}
              </a>
            ))}
          </span>
        ))}
      </p>

      {list.length > 0 && (
        <ol className="sources" aria-label="Sources">
          <li className="sources-label">SOURCES</li>
          {list.map((s, i) => (
            <li key={i} id={`${id}-src-${i + 1}`}>
              <span className="sources-num">{i + 1}</span>
              <div>
                <Link href={`/documents/${s.doc_id}`} className="sources-doc">
                  {s.title}
                </Link>
                <div className="source">
                  <Quote text={s.quote} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
