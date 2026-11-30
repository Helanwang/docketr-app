// TEST ONLY (local machine): POST /api/gemma-ocr { image: base64 (no data: prefix), backend?: "runpod" | "local" }
// Sends one page image to Gemma (Runpod serverless by default, or Ollama on this Mac) and returns
// the text it reads. Used by /ocr-test?engine=gemma. Off in production.
import { NextResponse } from "next/server";
import { askGemma, type GemmaBackend } from "@/lib/gemma";

export const runtime = "nodejs";
export const maxDuration = 600;

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Off" }, { status: 404 });
  const { image, backend } = (await req.json()) as { image?: string; backend?: GemmaBackend };
  if (!image) return NextResponse.json({ error: "No image" }, { status: 400 });
  try {
    const r = await askGemma(backend === "local" ? "local" : "runpod", [
      {
        role: "user",
        content:
          "Transcribe all the text in this document image exactly as written, line by line, top to bottom. Keep every number, date, ID, amount and name exactly. Output only the text, no commentary.",
        image,
      },
    ], 4000);
    return NextResponse.json({ text: r.text, model: r.model });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
