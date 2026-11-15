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

  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  const { data: doc } = await supabase.from("documents").select("title, file_path, mime_type").eq("id", id).single();
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { data: blob, error } = await supabase.storage.from("documents").download(doc.file_path);
  if (error || !blob) return NextResponse.json({ error: "Couldn't download the file." }, { status: 500 });
  const bytes = Buffer.from(await blob.arrayBuffer());
  const type = doc.mime_type as SupportedType;

  const pdf = type === "application/pdf" ? await pdfText(new Uint8Array(bytes)) : null;
  const attempt = (prefer: "auto" | "read-file") =>
    readDocument(bytes, type, "", prefer).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
  const [oldWay, newWay] = await Promise.all([attempt("read-file"), attempt("auto")]);
  // Claude Opus 5.5: $4 per million tokens read, $20 per million written.
  const cost = (u: { input_tokens: number; output_tokens: number }) => (u.input_tokens * 4 + u.output_tokens * 20) / 1e6;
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
    old: brief(oldWay),
    new: brief(newWay),
  });
}
