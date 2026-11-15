"use client";

// Draws each PDF page with pdf.js, looks for the quote in the text printed on the page,
// and puts blue boxes over the matching words. Photos are shown as-is.
import { useEffect, useRef, useState } from "react";
import { findInPdf, type PageView } from "@/lib/find-in-pdf";

type Status =
  | { kind: "loading" }
  | { kind: "found"; page: number }
  | { kind: "no-text" } // scanned PDF: pages are pictures
  | { kind: "not-found" }
  | { kind: "image" }
  | { kind: "error"; message: string };

export function CheckOriginal({ fileUrl, mimeType, quote }: { fileUrl: string | null; mimeType: string; quote: string }) {
  const isImage = mimeType.startsWith("image/");
  const [status, setStatus] = useState<Status>(isImage ? { kind: "image" } : { kind: "loading" });
  const [pages, setPages] = useState<PageView[]>([]);
  const holder = useRef<HTMLDivElement>(null);
  const firstHit = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isImage || !fileUrl) return;
    let live = true;
    (async () => {
      try {
        const width = Math.min(holder.current?.clientWidth ?? 800, 900);
        const result = await findInPdf(fileUrl, quote, width);
        if (!live) return;
        setPages(result.pages);
        setStatus(result.status === "found" ? { kind: "found", page: result.foundOn } : { kind: result.status });
      } catch (e) {
        if (live) setStatus({ kind: "error", message: e instanceof Error ? e.message : "Couldn't open the PDF." });
      }
    })();
    return () => {
      live = false;
    };
  }, [fileUrl, isImage, quote]);

  // Bring the first highlight into view once the pages are drawn.
  useEffect(() => {
    if (status.kind === "found") firstHit.current?.scrollIntoView({ block: "center" });
  }, [status]);

  const message = {
    loading: "Opening the original…",
    found: status.kind === "found" ? `Found on page ${status.page} of the original. Highlighted in blue.` : "",
    "no-text":
      "This PDF is a scan (each page is a picture), so there's no text on it to search. Compare the quote with the page by eye.",
    "not-found":
      "Couldn't find this exact wording on the page. Compare by eye: Docketr's copy may have read something differently.",
    image: "This is a photo, so there's no text on it to search. Compare the quote with the photo by eye.",
    error: status.kind === "error" ? `Couldn't open the original: ${status.message}` : "",
  }[status.kind];

  let hitMarked = false;

  return (
    <section className="check">
      <div className="box check-quote">
        <span className="box-label">DOCKETR&apos;S COPY SAYS</span>
        <p className="check-text">“{quote.replace(/\s+/g, " ").trim() || "No quote given"}”</p>
        <p className={`check-status ${status.kind}`}>{message}</p>
      </div>

      <div ref={holder} className="check-file">
        {!fileUrl && <p className="muted">The original file couldn&apos;t be loaded.</p>}
        {fileUrl && isImage && (
          // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
          <img src={fileUrl} alt="Your original document" className="check-image" />
        )}
        {pages.map((p, i) => (
          <div key={i} className="check-page" style={{ width: p.width, height: p.height }}>
            <CanvasSlot canvas={p.canvas} />
            {p.boxes.map((b, j) => {
              const first = !hitMarked;
              hitMarked = true;
              return <div key={j} ref={first ? firstHit : undefined} className="check-hit" style={b} />;
            })}
            <span className="check-page-num">PAGE {p.number}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// Puts an already-drawn canvas into the page.
export function CanvasSlot({ canvas }: { canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    el.replaceChildren(canvas);
  }, [canvas]);
  return <div ref={ref} className="check-canvas" />;
}
