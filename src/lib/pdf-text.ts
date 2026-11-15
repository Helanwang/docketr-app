// Pulls the text out of a PDF for free (no AI), in reading order, one printed line per line.
// Most PDFs from email and websites carry their text inside; scans and photos-as-PDF don't.
// Includes values typed into fillable form boxes (like the DMV card's ID and expiry date),
// which PDFs store separately from the printed text. Server-only.

type Piece = { str: string; x: number; y: number; h: number };

export type PdfText = {
  text: string; // the whole document, pages separated by a blank line
  pages: number;
  hasText: boolean; // false for scans: send the PDF to Claude to read instead
};

// Invisible control characters (like the "null" character some PDFs contain) can't be stored
// in the database and would make the whole save fail; tabs and line breaks are kept.
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g, "");

export async function pdfText(bytes: Uint8Array): Promise<PdfText> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
  const pdf = await task.promise;

  const pageTexts: string[] = [];
  let chars = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const pieces: Piece[] = [];

    const content = await page.getTextContent();
    for (const it of content.items) {
      if (!("str" in it)) continue;
      const str = clean(it.str);
      if (!str.trim()) continue;
      const [, , c, d, x, y] = it.transform as number[];
      pieces.push({ str, x, y, h: Math.hypot(c, d) || 10 });
    }
    for (const a of await page.getAnnotations()) {
      const value = typeof a.fieldValue === "string" ? clean(a.fieldValue).trim() : "";
      if (!value || !Array.isArray(a.rect)) continue;
      const [x1, y1, , y2] = a.rect as number[];
      pieces.push({ str: value, x: x1, y: Math.max(y1, y2) - 2, h: Math.abs(y2 - y1) || 10 });
    }

    // Top to bottom (PDF y grows upward), then left to right; pieces at about the same
    // height belong to the same printed line.
    pieces.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: Piece[][] = [];
    for (const p of pieces) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(line[0].y - p.y) < Math.min(line[0].h, p.h) * 0.5) line.push(p);
      else lines.push([p]);
    }
    const text = lines
      .map((line) =>
        line
          .sort((a, b) => a.x - b.x)
          .map((p) => p.str.trim())
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter(Boolean)
      .join("\n");
    chars += text.replace(/\s/g, "").length;
    pageTexts.push(text);
  }
  await task.destroy();

  // A scan has little or no text; a real text PDF has plenty on most pages.
  const hasText = chars >= 100 && chars / Math.max(1, pdf.numPages) >= 40;
  return { text: pageTexts.join("\n\n"), pages: pdf.numPages, hasText };
}
