"use client";

// Hover popup for "Check original": the real page where the quote appears, with the
// matching words highlighted in blue. Only that one page is drawn, so it opens fast
// even for long PDFs. Clicking the link still opens the full Check original page.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { findInPdf, type FindResult } from "@/lib/find-in-pdf";
import { CanvasSlot } from "./documents/[id]/check/check-original";
import { loadDoc } from "./source-preview";

export type CheckTarget = { docId: string; quote: string; rect: DOMRect };

const WIDTH = 520;
const ZOOM = 1.7;

export function CheckPopover({ target, onEnter, onLeave }: { target: CheckTarget; onEnter: () => void; onLeave: () => void }) {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "pdf"; result: FindResult } | { kind: "image"; url: string } | { kind: "error"; message: string }
  >({ kind: "loading" });
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const width = typeof window === "undefined" ? WIDTH : Math.min(WIDTH, window.innerWidth - 32);

  useEffect(() => {
    let live = true;
    setState({ kind: "loading" });
    (async () => {
      try {
        const doc = await loadDoc(target.docId);
        if (!doc.file_url) throw new Error("The original file couldn't be loaded.");
        if (doc.mime_type.startsWith("image/")) {
          if (live) setState({ kind: "image", url: doc.file_url });
          return;
        }
        // Drawn bigger than the popup (ZOOM) so the words are readable; it scrolls to the highlight.
        const result = await findInPdf(doc.file_url, target.quote, Math.round((width - 2) * ZOOM), { onlyHitPage: true });
        if (live) setState({ kind: "pdf", result });
      } catch (e) {
        if (live) setState({ kind: "error", message: e instanceof Error ? e.message : "Couldn't open the original." });
      }
    })();
    return () => {
      live = false;
    };
  }, [target.docId, target.quote, width]);

  // Place it next to the link: below if there's room, otherwise above; keep it on screen.
  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const height = panelRef.current?.offsetHeight ?? 400;
    const left = Math.max(16, Math.min(target.rect.left, vw - width - 16));
    const below = target.rect.bottom + 8;
    const top = below + height <= vh - 16 ? below : Math.max(16, target.rect.top - height - 8);
    setPos({ top, left, width });
  }, [target, state, width]);

  // Scroll the page so the highlight sits in the middle of the popup.
  useEffect(() => {
    const hit = hitRef.current;
    const body = bodyRef.current;
    if (hit && body) {
      body.scrollTop = hit.offsetTop - body.clientHeight / 2 + hit.offsetHeight / 2;
      body.scrollLeft = hit.offsetLeft - body.clientWidth / 2 + hit.offsetWidth / 2;
    }
  }, [state]);

  const page = state.kind === "pdf" ? state.result.pages[0] : null;
  const status =
    state.kind === "loading"
      ? "Opening the original…"
      : state.kind === "error"
        ? state.message
        : state.kind === "image"
          ? "Photo: compare the quote with it by eye."
          : state.result.status === "found"
            ? `✓ Found on page ${state.result.foundOn}`
            : state.result.status === "no-text"
              ? "Scanned PDF: no text to search, compare by eye."
              : "Couldn't find this exact wording. Compare by eye.";

  return (
    <div
      ref={panelRef}
      className="box check-pop"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: "hidden" }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      role="dialog"
      aria-label="Original page"
    >
      <div className={`check-pop-head ${state.kind === "pdf" ? state.result.status : state.kind}`}>
        <span className="box-label">ORIGINAL{page ? ` · PAGE ${page.number}` : ""}</span>
        <span className="check-pop-status">{status}</span>
      </div>
      <div ref={bodyRef} className="check-pop-body">
        {state.kind === "loading" && <div className="check-pop-wait"><span className="blink" /></div>}
        {state.kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
          <img src={state.url} alt="Your original document" className="check-pop-image" />
        )}
        {page && (
          <div className="check-page" style={{ width: page.width, height: page.height }}>
            <CanvasSlot canvas={page.canvas} />
            {page.boxes.map((b, j) => (
              <div key={j} ref={j === 0 ? hitRef : undefined} className="check-hit" style={b} />
            ))}
          </div>
        )}
      </div>
      <div className="check-pop-foot">Click the link to open the full view</div>
    </div>
  );
}
