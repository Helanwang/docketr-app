"use client";

// Shows a real document (a PDF drawn with pdf.js, or an image) in a scrollable, zoomable frame.
// Helan, 2026-11-27: zooming out must stop at the paper itself, with no black space around it, which
// the browser's own PDF viewer can't do. Here the smallest zoom is "the paper fills the width".
// Zoom with the + and - buttons, or pinch (Ctrl/Cmd + scroll) on a trackpad.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

const MIN_ZOOM = 1; // the paper exactly fills the width
const MAX_ZOOM = 5;

// Each PDF is opened once, however many places show it.
const opened = new Map<string, Promise<PDFDocumentProxy>>();
async function openPdf(url: string) {
  const key = url.split("?")[0]; // signed links change, the file doesn't
  if (!opened.has(key)) {
    opened.set(
      key,
      import("pdfjs-dist").then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        return pdfjs.getDocument({ url }).promise;
      }),
    );
  }
  return opened.get(key)!;
}

const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));

export function DocView({ url, mime, name }: { url: string; mime: string; name: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [settled, setSettled] = useState(1); // the zoom the pages are sharply drawn at (after a pause)
  const [width, setWidth] = useState(0);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [aspects, setAspects] = useState<number[]>([]); // height / width of each page
  const [failed, setFailed] = useState<string | null>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const zoomRef = useRef(1);
  const keep = useRef<{ x: number; y: number } | null>(null); // the scroll position to restore after a zoom
  const isPdf = mime.includes("pdf");

  const applyZoom = useCallback((next: number, px?: number, py?: number) => {
    const el = rootRef.current;
    const old = zoomRef.current;
    const z = clampZoom(next);
    if (z === old) return;
    if (el) {
      const x = px ?? el.clientWidth / 2;
      const y = py ?? el.clientHeight / 2;
      keep.current = { x: ((el.scrollLeft + x) / old) * z - x, y: ((el.scrollTop + y) / old) * z - y };
    }
    zoomRef.current = z;
    setZoom(z);
  }, []);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (el && keep.current) {
      el.scrollLeft = keep.current.x;
      el.scrollTop = keep.current.y;
      keep.current = null;
    }
  }, [zoom]);

  // Pinch (Ctrl/Cmd + scroll) zooms around the pointer; plain scrolling just scrolls.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      applyZoom(zoomRef.current * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyZoom]);

  // The frame's width decides how big the paper is at 100%.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setSettled(zoom), 220);
    return () => window.clearTimeout(t);
  }, [zoom]);

  useEffect(() => {
    if (!isPdf) return;
    let live = true;
    openPdf(url)
      .then(async (doc) => {
        const dims: number[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const v = (await doc.getPage(n)).getViewport({ scale: 1 });
          dims.push(v.height / v.width);
        }
        if (live) {
          setPdf(doc);
          setAspects(dims);
        }
      })
      .catch((e) => {
        console.error("Document viewer failed:", e);
        if (live) setFailed(String((e as Error)?.message ?? e));
      });
    return () => {
      live = false;
    };
  }, [url, isPdf]);

  // Draw each page sharply at the current size.
  useEffect(() => {
    if (!pdf || !width) return;
    let live = true;
    const tasks: RenderTask[] = [];
    (async () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let n = 1; n <= pdf.numPages; n++) {
        const canvas = canvases.current[n - 1];
        if (!canvas || !live) continue;
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width * settled * dpr) / base.width });
        const off = document.createElement("canvas");
        off.width = Math.floor(viewport.width);
        off.height = Math.floor(viewport.height);
        const task = page.render({ canvas: off, viewport });
        tasks.push(task);
        try {
          await task.promise;
        } catch {
          return; // cancelled by a newer draw
        }
        if (!live) return;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
      }
    })();
    return () => {
      live = false;
      tasks.forEach((t) => t.cancel());
    };
  }, [pdf, width, settled]);

  return (
    <div className="dv-wrap">
      <div ref={rootRef} className="dv" data-scroll>
        <div className="dv-content" style={{ width: `${zoom * 100}%` }}>
          {isPdf ? (
            failed ? (
              <p className="muted dv-msg" title={failed}>Couldn&apos;t show this file here.</p>
            ) : (
              aspects.map((a, i) => (
                <canvas key={i} ref={(c) => { canvases.current[i] = c; }} className="dv-page" style={{ aspectRatio: `1 / ${a}` }} aria-label={`${name}, page ${i + 1}`} />
              ))
            )
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
            <img src={url} alt={name} className="dv-img" draggable={false} />
          )}
        </div>
      </div>
      <div className="dv-zoom" data-nodrag>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => applyZoom(zoomRef.current / 1.25)}>−</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => applyZoom(zoomRef.current * 1.25)}>+</button>
      </div>
    </div>
  );
}
