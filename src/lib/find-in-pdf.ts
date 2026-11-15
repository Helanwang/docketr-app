// Finds a quote on the real pages of a PDF and returns drawn pages with blue boxes over it.
// Used by the Check original page (all pages) and the hover popup (only the matching page).
// Browser-only: uses pdf.js and <canvas>.

import type { PDFDocumentProxy } from "pdfjs-dist";

export type Box = { left: number; top: number; width: number; height: number };
export type PageView = { number: number; width: number; height: number; boxes: Box[]; canvas: HTMLCanvasElement };
export type FindResult = {
  pages: PageView[];
  status: "found" | "no-text" | "not-found"; // no-text = scanned PDF, pages are pictures
  foundOn: number; // first page with a match, 0 if none
};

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

async function pdfjsLib() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

// Each PDF is downloaded once per page visit, however many times it's hovered.
const docs = new Map<string, Promise<PDFDocumentProxy>>();
async function openPdf(url: string) {
  const key = url.split("?")[0]; // signed links change, the file doesn't
  if (!docs.has(key)) docs.set(key, pdfjsLib().then((p) => p.getDocument({ url }).promise));
  return docs.get(key)!;
}

export async function findInPdf(
  fileUrl: string,
  quote: string,
  width: number,
  { onlyHitPage = false }: { onlyHitPage?: boolean } = {},
): Promise<FindResult> {
  const pdfjs = await pdfjsLib();
  const pdf = await openPdf(fileUrl);
  const target = normalize([quote]).text;

  // Pass 1: find the quote on each page (cheap: text only, nothing drawn yet).
  const found: { number: number; boxes: Box[]; scale: number }[] = [];
  let anyText = false;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const scale = width / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale });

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
    const boxes = tryMatch(pieces.slice(0, printedCount)) ?? tryMatch(pieces) ?? tryMatch(byPosition) ?? [];
    found.push({ number: n, boxes, scale });
    if (onlyHitPage && boxes.length) break; // popup: stop at the first match
  }

  const hit = found.find((f) => f.boxes.length);
  const foundOn = hit?.number ?? 0;

  // Pass 2: draw the pages we'll show (popup: just the matching page, or page 1).
  const toDraw = onlyHitPage ? [hit ?? found[0]] : found;
  const ratio = window.devicePixelRatio || 1;
  const pages: PageView[] = [];
  for (const f of toDraw) {
    const page = await pdf.getPage(f.number);
    const viewport = page.getViewport({ scale: f.scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    await page.render({ canvas, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined }).promise;
    pages.push({ number: f.number, width: viewport.width, height: viewport.height, boxes: f.boxes, canvas });
  }

  return { pages, foundOn, status: foundOn ? "found" : anyText ? "not-found" : "no-text" };
}
