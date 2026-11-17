// TEST ONLY (local machine): GET /api/ocr-test
// Lists the signed-in person's photos and scanned PDFs (PDFs with no text of their own), with the
// details Claude saved at upload and the logged cost of the upload closest in time, so the
// /ocr-test page can check the free text reader against them. Off in production.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { pdfText } from "@/lib/pdf-text";

export const runtime = "nodejs";

export async function GET() {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Off" }, { status: 404 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: docs } = await supabase
    .from("documents")
    .select("id, title, display_name, mime_type, file_path, full_text, details, created_at")
    .order("created_at", { ascending: false });
  const { data: costs } = await supabase.from("ai_costs").select("kind, cost_usd, created_at").eq("kind", "upload");

  const out = [];
  for (const d of docs ?? []) {
    let kind: "photo" | "scan" | null = null;
    if (d.mime_type?.startsWith("image/")) kind = "photo";
    else if (d.mime_type === "application/pdf") {
      const { data: blob } = await supabase.storage.from("documents").download(d.file_path);
      if (!blob) continue;
      try {
        const pdf = await pdfText(new Uint8Array(await blob.arrayBuffer()));
        if (!pdf.hasText) kind = "scan";
      } catch {
        kind = "scan";
      }
    }
    if (!kind) continue;
    // The upload cost logged within 3 minutes after the document was saved (the log has no document id).
    const t = new Date(d.created_at).getTime();
    const near = (costs ?? [])
      .map((c) => ({ usd: Number(c.cost_usd), dt: Math.abs(new Date(c.created_at).getTime() - t) }))
      .filter((c) => c.dt < 3 * 60_000)
      .sort((a, b) => a.dt - b.dt)[0];
    const { data: signed } = await supabase.storage.from("documents").createSignedUrl(d.file_path, 3600);
    out.push({
      id: d.id,
      title: d.display_name || d.title,
      kind,
      mime_type: d.mime_type,
      created_at: d.created_at,
      full_text: d.full_text ?? "",
      details: d.details ?? [],
      cost_usd: near?.usd ?? null,
      file_url: signed?.signedUrl ?? null,
    });
  }
  return NextResponse.json({ docs: out, uploadCosts: (costs ?? []).map((c) => Number(c.cost_usd)) });
}
