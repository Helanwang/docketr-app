// TEST ONLY (local machine, never the live site): POST /api/extract-compare { id }
// Reads one of your saved documents both ways, the old way (Claude reads the file and types
// it all up) and the new way (free text copy + Claude writes only the details), and returns
// both results with their token counts. Saves nothing.

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readDocument, type SupportedType } from "@/lib/extract";
import { pdfText } from "@/lib/pdf-text";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Not available." }, { status: 404 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  // compare: "path" = old way vs new way (both Opus); "model" = new way with Opus vs Sonnet;
  // "effort" = new way with Opus thinking at medium vs low.
  const { id, compare = "path" } = (await request.json().catch(() => ({}))) as { id?: string; compare?: string };
  const { data: doc } = await supabase.from("documents").select("title, file_path, mime_type").eq("id", id).single();
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { data: blob, error } = await supabase.storage.from("documents").download(doc.file_path);
  if (error || !blob) return NextResponse.json({ error: "Couldn't download the file." }, { status: 500 });
  const bytes = Buffer.from(await blob.arrayBuffer());
  const type = doc.mime_type as SupportedType;

  const pdf = type === "application/pdf" ? await pdfText(new Uint8Array(bytes)) : null;
  const attempt = (prefer: "auto" | "read-file", model = "claude-opus-5-5", effort: "low" | "medium" = "medium") =>
    readDocument(bytes, type, "", prefer, model, effort).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
  const [oldWay, newWay] =
    compare === "model"
      ? await Promise.all([attempt("auto", "claude-opus-5-5"), attempt("auto", "claude-sonnet-5-5")])
      : compare === "effort"
        ? await Promise.all([attempt("auto", "claude-opus-5-5", "medium"), attempt("auto", "claude-opus-5-5", "low")])
        : await Promise.all([attempt("read-file"), attempt("auto")]);
  // Per million tokens: Opus 5.5 $4 read / $20 written; Sonnet 5.5 $2 / $10.
  const price = (m: string) => (m.startsWith("claude-sonnet") ? [2, 10] : [4, 20]);
  const sideModel = (side: "old" | "new") => (compare === "model" && side === "new" ? "claude-sonnet-5-5" : "claude-opus-5-5");
  let currentSide: "old" | "new" = "old";
  const cost = (u: { input_tokens: number; output_tokens: number }) => {
    const [a, b] = price(sideModel(currentSide));
    return (u.input_tokens * a + u.output_tokens * b) / 1e6;
  };
  const brief = (r: Awaited<ReturnType<typeof readDocument>> | { error: string }) =>
    "error" in r ? r : {
    mode: r.mode,
    in: r.usage.input_tokens,
    out: r.usage.output_tokens,
    dollars: Number(cost(r.usage).toFixed(4)),
    name: r.details.display_name,
    one_liner: r.details.one_liner,
    folder: [r.details.area, r.details.topic, r.details.year].join(" › "),
    details: r.details.details.map((d) => `${d.kind}: ${d.label} = ${d.value}${d.date_iso ? ` (${d.date_iso})` : ""}`),
    textChars: r.details.full_text.length,
  };
  return NextResponse.json({
    title: doc.title,
    pages: pdf?.pages,
    pdfHasText: pdf?.hasText,
    compare,
    old: ((currentSide = "old"), brief(oldWay)),
    new: ((currentSide = "new"), brief(newWay)),
  });
}
