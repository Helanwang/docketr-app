"use client";

// A small picture of the real file: the image itself, or page 1 of a PDF drawn with pdf.js.
import { useEffect, useState } from "react";

const done = new Map<string, string>(); // file (without the signed part) -> picture as a data link
const pending = new Map<string, Promise<string>>(); // one drawing per file, shared by every card and re-run

function drawFirstPage(url: string): Promise<string> {
  const key = url.split("?")[0]; // signed links change, the file doesn't
  const hit = done.get(key);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(key);
  if (!p) {
    p = (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const pdf = await pdfjs.getDocument({ url }).promise;
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 640 / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const pic = canvas.toDataURL("image/jpeg", 0.8);
      done.set(key, pic);
      return pic;
    })().finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

export function DocThumb({ url, mime }: { url: string | null; mime: string }) {
  const isPdf = mime.includes("pdf");
  const [pdfPic, setPdfPic] = useState<string | null>(url && isPdf ? (done.get(url.split("?")[0]) ?? null) : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!url || !isPdf || pdfPic) return;
    let live = true; // ignore the answer if this card is gone or the effect re-ran
    drawFirstPage(url)
      .then((pic) => live && setPdfPic(pic))
      .catch((e) => {
        console.error("Map preview failed:", e);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [url, isPdf, pdfPic]);

  const src = mime.startsWith("image/") ? url : pdfPic;
  return (
    <div className="mc-thumb">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
        <img src={src} alt="" draggable={false} />
      ) : (
        <span className="mc-thumb-empty">{failed ? "No preview" : isPdf ? "Loading preview…" : "No preview"}</span>
      )}
    </div>
  );
}
