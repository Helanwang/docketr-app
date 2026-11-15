"use client";

// Floating preview for a source: a small picture of the original file on top,
// then the document's full text, scrolled to the quoted line and highlighted.
// Opens on hover (desktop) or tap (phone). Clicking the picture opens the original.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type DocData = { title: string; mime_type: string; text: string; file_url: string | null };

// One fetch per document per page visit.
const cache = new Map<string, Promise<DocData>>();
function loadDoc(id: string): Promise<DocData> {
  if (!cache.has(id)) {
    cache.set(
      id,
      fetch(`/api/documents/${id}`).then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Couldn't load the document.");
        return d as DocData;
      }),
    );
  }
  return cache.get(id)!;
}

// Find the quote in the text even if spaces or line breaks differ.
function findQuote(text: string, quote: string): [number, number] | null {
  const q = quote.trim();
  if (!q) return null;
  const exact = text.indexOf(q);
  if (exact !== -1) return [exact, exact + q.length];
  const words = q.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const m = new RegExp(words.join("\\s+"), "i").exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}

export type PreviewTarget = { docId: string; quote: string; rect: DOMRect };

export function SourcePreview({
  target,
  onEnter,
  onLeave,
}: {
  target: PreviewTarget;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const [doc, setDoc] = useState<DocData | null>(null);
  const [error, setError] = useState("");
  const markRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    let live = true;
    setDoc(null);
    setError("");
    loadDoc(target.docId)
      .then((d) => live && setDoc(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load the document."));
    return () => {
      live = false;
    };
  }, [target.docId]);

  // Place the panel under the hovered item, or above it if there's no room; keep it on screen.
  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(440, vw - 32);
    const height = panelRef.current?.offsetHeight ?? 420;
    const left = Math.max(16, Math.min(target.rect.left, vw - width - 16));
    const below = target.rect.bottom + 8;
    const top = below + height <= vh - 16 ? below : Math.max(16, target.rect.top - height - 8);
    setPos({ top, left, width });
  }, [target, doc]);

  // Scroll the text so the highlighted quote sits near the middle.
  useEffect(() => {
    const mark = markRef.current;
    const body = bodyRef.current;
    if (mark && body) body.scrollTop = mark.offsetTop - body.clientHeight / 2 + mark.offsetHeight / 2;
  }, [doc, target.quote]);

  const range = doc ? findQuote(doc.text, target.quote) : null;
  const isImage = doc?.mime_type.startsWith("image/");

  return (
    <div
      ref={panelRef}
      className="box src-preview"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: "hidden" }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      role="dialog"
      aria-label="Source preview"
    >
      {!doc && !error && <p className="muted src-loading">Opening document…</p>}
      {error && <p className="src-error">{error}</p>}
      {doc && (
        <>
          <div className="src-head">
            {doc.file_url && isImage && (
              <a href={doc.file_url} target="_blank" rel="noreferrer" title="Open the original">
                {/* eslint-disable-next-line @next/next/no-img-element -- the user's own private file */}
                <img src={doc.file_url} alt="" className="src-thumb" />
              </a>
            )}
            <div className="src-title">
              <strong>{doc.title}</strong>
              {doc.file_url && (
                <a href={doc.file_url} target="_blank" rel="noreferrer" className="link">
                  Open the original {isImage ? "photo" : "PDF"} ↗
                </a>
              )}
            </div>
          </div>
          <div ref={bodyRef} className="src-body">
            {range ? (
              <>
                {doc.text.slice(0, range[0])}
                <mark ref={markRef}>{doc.text.slice(range[0], range[1])}</mark>
                {doc.text.slice(range[1])}
              </>
            ) : (
              <>
                <mark ref={markRef}>{target.quote}</mark>
                {"\n\n"}
                {doc.text}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
