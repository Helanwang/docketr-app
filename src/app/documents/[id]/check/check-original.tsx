"use client";

// Draws each PDF page with pdf.js, looks for the quote in the text printed on the page,
// and puts blue boxes over the matching words. Photos are shown as-is.
import { useEffect, useRef, useState } from "react";

type Status =
  | { kind: "loading" }
  | { kind: "found"; page: number }
  | { kind: "no-text" } // scanned PDF: pages are pictures
  | { kind: "not-found" }
  | { kind: "image" }
  | { kind: "error"; message: string };

type Box = { left: number; top: number; width: number; height: number };
type PageView = { width: number; height: number; boxes: Box[]; canvas: HTMLCanvasElement };

// Lowercase with ALL spaces removed, plus a map from each character back to its text piece.
// Ignoring spaces matters because PDFs and Docketr's copy often space things differently
// ("DLN/ID:1606094897" vs "DLN/ID: 1606094897"). Curly quotes and dashes are made plain too.
function normalize(pieces: string[]) {
  let out = "";
  const owner: number[] = [];
  pieces.forEach((p, i) => {
    for (const ch of p) {
      if (/\s/.test(ch)) continue;
      out += ch.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, "-");
      owner.push(i);
    }
  });
  return { text: out, owner };
}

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
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const pdf = await pdfjs.getDocument({ url: fileUrl }).promise;
        const width = Math.min(holder.current?.clientWidth ?? 800, 900);
        const target = normalize([quote]).text;

        const views: PageView[] = [];
        let foundOn = 0;
        let anyText = false;
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const scale = width / base.width;
          const viewport = page.getViewport({ scale });

          // Draw the page sharply on high-resolution screens.
          const ratio = window.devicePixelRatio || 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);
          await page.render({
            canvas,
            viewport,
            transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
          }).promise;

          // Every piece of text on the page, with where it sits: the printed words, plus
          // anything typed into fillable form boxes (those are stored separately in a PDF).
          const content = await page.getTextContent();
          const pieces: { str: string; box: Box }[] = [];
          for (const it of content.items) {
            if (!("str" in it) || !it.str) continue;
            const t = pdfjs.Util.transform(viewport.transform, it.transform);
            const h = Math.hypot(t[2], t[3]);
            pieces.push({ str: it.str, box: { left: t[4], top: t[5] - h, width: it.width * scale, height: h * 1.2 } });
          }
          const printedCount = pieces.length;
          for (const a of await page.getAnnotations()) {
            const value = typeof a.fieldValue === "string" ? a.fieldValue : "";
            if (!value.trim() || !Array.isArray(a.rect)) continue;
            const [x1, y1] = viewport.convertToViewportPoint(a.rect[0], a.rect[1]);
            const [x2, y2] = viewport.convertToViewportPoint(a.rect[2], a.rect[3]);
            pieces.push({
              str: value,
              box: { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) },
            });
          }
          if (pieces.some((p) => p.str.trim())) anyText = true;

          // Look in the printed text first (in its own order). If that fails, look again with
          // form values mixed in, sorted top-to-bottom then left-to-right like you'd read it.
          const tryMatch = (list: typeof pieces) => {
            const { text, owner } = normalize(list.map((p) => p.str));
            const at = target ? text.indexOf(target) : -1;
            if (at === -1) return null;
            return [...new Set(owner.slice(at, at + target.length))].map((i) => list[i].box);
          };
          const byPosition = [...pieces].sort((a, b) =>
            Math.abs(a.box.top - b.box.top) > Math.min(a.box.height, b.box.height) / 2
              ? a.box.top - b.box.top
              : a.box.left - b.box.left,
          );
          const boxes: Box[] = tryMatch(pieces.slice(0, printedCount)) ?? tryMatch(pieces) ?? tryMatch(byPosition) ?? [];
          if (boxes.length && !foundOn) foundOn = n;
          views.push({ width: viewport.width, height: viewport.height, boxes, canvas });
          if (!live) return;
        }
        if (!live) return;
        setPages(views);
        setStatus(foundOn ? { kind: "found", page: foundOn } : anyText ? { kind: "not-found" } : { kind: "no-text" });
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
            <span className="check-page-num">PAGE {i + 1}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// Puts an already-drawn canvas into the page.
function CanvasSlot({ canvas }: { canvas: HTMLCanvasElement }) {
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
