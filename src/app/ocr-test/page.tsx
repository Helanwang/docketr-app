"use client";

// TEST ONLY (local machine): /ocr-test?id=<document id>
// Reads one of your saved documents with Tesseract, the free text recognition that runs in
// the browser (no AI, nothing sent anywhere), and compares it with the text Claude typed up
// at upload: does every number, amount and date Claude found also appear in the free reading?
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

type Result = {
  title: string;
  pages: number;
  seconds: number;
  confidence: number; // Tesseract's own 0-100 score, averaged over pages
  ocrText: string;
  checked: number; // numbers/amounts/dates in Claude's text
  matched: number;
  missing: string[];
};

// Numbers, amounts, dates and IDs: the things a misread would make wrong.
function keyValues(text: string) {
  const found = text.match(/\$?\d[\d,./:-]*\d|\b\d{3,}\b/g) ?? [];
  return [...new Set(found.map((v) => v.replace(/[,$]/g, "")).filter((v) => v.replace(/\D/g, "").length >= 3))];
}
const squash = (s: string) => s.replace(/[\s,$]/g, "");

function OcrTest() {
  const id = useSearchParams().get("id");
  const [status, setStatus] = useState("Starting…");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !id) return;
    (async () => {
      try {
        const doc = await fetch(`/api/documents/${id}`).then((r) => r.json());
        if (!doc.file_url) throw new Error(doc.error ?? "No file");
        const t0 = performance.now();
        const Tesseract = (await import("tesseract.js")).default;
        const worker = await Tesseract.createWorker("eng");

        // Each page drawn as a sharp image (about 200 dpi), then read by Tesseract.
        const images: (HTMLCanvasElement | string)[] = [];
        if (doc.mime_type === "application/pdf") {
          const pdfjs = await import("pdfjs-dist");
          pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
          const pdf = await pdfjs.getDocument({ url: doc.file_url }).promise;
          for (let n = 1; n <= pdf.numPages; n++) {
            setStatus(`Drawing page ${n} of ${pdf.numPages}…`);
            const page = await pdf.getPage(n);
            const viewport = page.getViewport({ scale: 200 / 72 });
            const canvas = document.createElement("canvas");
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            await page.render({ canvas, viewport }).promise;
            images.push(canvas);
          }
        } else {
          images.push(doc.file_url);
        }

        let text = "";
        let conf = 0;
        for (let i = 0; i < images.length; i++) {
          setStatus(`Reading page ${i + 1} of ${images.length}…`);
          const { data } = await worker.recognize(images[i]);
          text += (i ? "\n\n" : "") + data.text;
          conf += data.confidence;
        }
        await worker.terminate();

        const claudeValues = keyValues(doc.text);
        const ocr = squash(text);
        const missing = claudeValues.filter((v) => !ocr.includes(squash(v)));
        const r: Result = {
          title: doc.title,
          pages: images.length,
          seconds: Math.round((performance.now() - t0) / 100) / 10,
          confidence: Math.round(conf / images.length),
          ocrText: text,
          checked: claudeValues.length,
          matched: claudeValues.length - missing.length,
          missing,
        };
        setResult(r);
        (window as unknown as { __ocr: Result }).__ocr = r;
        setStatus("Done");
      } catch (e) {
        setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
      }
    })();
  }, [id]);

  return (
    <main className="wrap">
      <h2>OCR test</h2>
      <p className="muted" id="ocr-status">{status}</p>
      {result && (
        <div className="box">
          <p>
            <strong>{result.title}</strong> · {result.pages} pages · {result.seconds}s · confidence {result.confidence}/100
          </p>
          <p>
            Numbers, amounts and dates from Claude&apos;s reading also found by Tesseract: {result.matched} of {result.checked}
          </p>
          {result.missing.length > 0 && <p>Missing or misread: {result.missing.join(", ")}</p>}
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>{result.ocrText}</pre>
        </div>
      )}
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
