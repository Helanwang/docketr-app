"use client";

// TEST ONLY (local machine): /ocr-test
// Reads every saved photo and scanned PDF with Tesseract, the free text recognition that runs in
// the browser (no AI, nothing sent anywhere), and checks each detail Claude found at upload
// (deadlines, amounts, dates, names): does it also appear in the free reading?
// /ocr-test?id=<document id> tests one document; /ocr-test?limit=N stops after N documents.
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

type Detail = { kind: string; label: string; value: string; source_line: string };
type Doc = {
  id: string;
  title: string;
  kind: "photo" | "scan";
  mime_type: string;
  full_text: string;
  details: Detail[];
  cost_usd: number | null;
  file_url: string | null;
};
type Check = { kind: string; label: string; value: string; found: "yes" | "close" | "no" };
type Row = {
  id: string;
  title: string;
  kind: string;
  pages: number;
  seconds: number;
  confidence: number;
  costUsd: number | null;
  claudeChars: number;
  ocrChars: number;
  checks: Check[];
  ocrText: string;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Common OCR swaps, so "O" for "0" or "l" for "1" counts as close, not missing.
const loose = (s: string) => norm(s).replace(/o/g, "0").replace(/[il|]/g, "1").replace(/s/g, "5").replace(/b/g, "8");

function check(value: string, ocr: string): Check["found"] {
  const v = norm(value);
  if (!v) return "yes";
  if (norm(ocr).includes(v)) return "yes";
  if (loose(ocr).includes(loose(value))) return "close";
  return "no";
}

async function pageImages(doc: Doc, setStatus: (s: string) => void) {
  const images: (HTMLCanvasElement | string)[] = [];
  if (doc.mime_type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ url: doc.file_url! }).promise;
    for (let n = 1; n <= pdf.numPages; n++) {
      setStatus(`${doc.title}: drawing page ${n} of ${pdf.numPages}…`);
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 200 / 72 }); // about 200 dpi
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvas, viewport }).promise;
      images.push(canvas);
    }
  } else {
    images.push(doc.file_url!);
  }
  return images;
}

// A page image as base64 JPEG/PNG (no "data:" prefix), for sending to Gemma.
async function toBase64(img: HTMLCanvasElement | string): Promise<string> {
  // Scanned pages: JPEG, at most 2000px on the long side, so each request stays well under Runpod's size limit.
  if (typeof img !== "string") {
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  }
  const blob = await fetch(img).then((r) => r.blob());
  return await new Promise((ok) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(",")[1]);
    fr.readAsDataURL(blob);
  });
}

function OcrTest() {
  const params = useSearchParams();
  const id = params.get("id");
  const limit = Number(params.get("limit") ?? 50);
  const engine = params.get("engine") === "gemma" ? "gemma" : "tesseract"; // ?engine=gemma uses Gemma in Ollama on this Mac
  const [status, setStatus] = useState("Starting…");
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (async () => {
      try {
        const list = await fetch("/api/ocr-test").then((r) => r.json());
        if (!list.docs) throw new Error(list.error ?? "No documents");
        const docs: Doc[] = (list.docs as Doc[]).filter((d) => (!id || d.id === id) && d.file_url).slice(0, limit);
        setStatus(`${docs.length} photos and scans to read…`);
        const Tesseract = engine === "gemma" ? null : (await import("tesseract.js")).default;
        const worker = Tesseract ? await Tesseract.createWorker("eng") : null;
        const done: Row[] = [];
        for (const doc of docs) {
          const t0 = performance.now();
          const images = await pageImages(doc, setStatus);
          let text = "";
          let conf = 0;
          for (let i = 0; i < images.length; i++) {
            setStatus(`${doc.title}: reading page ${i + 1} of ${images.length}… (${done.length + 1} of ${docs.length})`);
            if (engine === "gemma") {
              const b64 = await toBase64(images[i]);
              const r = await fetch("/api/gemma-ocr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: b64 }) }).then((x) => x.json());
              if (r.error) throw new Error(r.error);
              text += (i ? "\n\n" : "") + r.text;
              conf += 0;
            } else {
              const { data } = await worker!.recognize(images[i]);
              text += (i ? "\n\n" : "") + data.text;
              conf += data.confidence;
            }
          }
          const row: Row = {
            id: doc.id,
            title: doc.title,
            kind: doc.kind,
            pages: images.length,
            seconds: Math.round((performance.now() - t0) / 100) / 10,
            confidence: Math.round(conf / images.length),
            costUsd: doc.cost_usd,
            claudeChars: doc.full_text.length,
            ocrChars: text.length,
            checks: doc.details.map((d) => ({ kind: d.kind, label: d.label, value: d.value, found: check(d.value, text) })),
            ocrText: text,
          };
          done.push(row);
          setRows([...done]);
          (window as unknown as { __ocr: Row[] }).__ocr = done;
        }
        await worker?.terminate();
        setStatus("Done");
      } catch (e) {
        setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
      }
    })();
  }, [id, limit, engine]);

  return (
    <main className="wrap">
      <h2>OCR test</h2>
      <p className="muted" id="ocr-status">{status}</p>
      {rows.map((r) => {
        const yes = r.checks.filter((c) => c.found !== "no").length;
        return (
          <div className="box" key={r.id} style={{ marginBottom: 16 }}>
            <p>
              <strong>{r.title}</strong> · {r.kind} · {r.pages} page(s) · {r.seconds}s · confidence {r.confidence}/100 · details found {yes} of{" "}
              {r.checks.length}
            </p>
            <ul style={{ fontSize: 12 }}>
              {r.checks
                .filter((c) => c.found !== "yes")
                .map((c, i) => (
                  <li key={i}>
                    {c.found === "no" ? "MISSING" : "close"} · {c.kind} · {c.label}: {c.value}
                  </li>
                ))}
            </ul>
            <details>
              <summary>Free reader text</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>{r.ocrText}</pre>
            </details>
          </div>
        );
      })}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense>
      <OcrTest />
    </Suspense>
  );
}
