// POST /api/share   create a share link for one answer or one document.
//   { kind: "answer", question, parts, days }   or   { kind: "document", document_id, days, detail_indexes? }
// With detail_indexes, the link shows only those details: no summary and no original file
// (Helan, 2026-11-18: share a few boxes instead of the whole document).
// The link shows a frozen copy of exactly that answer or document (built here, from the
// user's own data only), plus private links to the original files that expire with the share.
// GET /api/share     list your share links.

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const ALLOWED_DAYS = [1, 7, 30];

type Source = { doc_id: string; title: string; quote: string };
type Part = { text: string; sources: Source[] };

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please sign in first.", 401);

  const body = await request.json().catch(() => null);
  const days = ALLOWED_DAYS.includes(body?.days) ? (body.days as number) : 7;
  const seconds = days * 86400;
  const expiresAt = new Date(Date.now() + seconds * 1000).toISOString();

  // A private link to one original file, valid as long as the share. RLS means this only
  // works for the user's own documents.
  const fileLink = async (docId: string) => {
    const { data: doc } = await supabase
      .from("documents")
      .select("id, title, display_name, mime_type, file_path")
      .eq("id", docId)
      .single();
    if (!doc) return null;
    const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.file_path, seconds);
    return { doc, url: signed?.signedUrl ?? null };
  };

  let kind: "answer" | "document";
  let title: string;
  let payload: Record<string, unknown>;

  if (body?.kind === "answer") {
    const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
    const parts = Array.isArray(body.parts) ? (body.parts as Part[]).slice(0, 100) : [];
    if (!question || parts.length === 0) return fail("Nothing to share.", 400);
    // Only documents the user owns can be attached; others are dropped.
    const files: Record<string, { name: string; mime: string; url: string | null }> = {};
    for (const id of [...new Set(parts.flatMap((p) => (p.sources ?? []).map((s) => s.doc_id)))].slice(0, 10)) {
      const f = await fileLink(id);
      if (f) files[id] = { name: f.doc.display_name || f.doc.title, mime: f.doc.mime_type, url: f.url };
    }
    const cleanParts = parts.map((p) => ({
      text: String(p.text ?? "").slice(0, 4000),
      sources: (p.sources ?? [])
        .filter((s) => files[s.doc_id])
        .map((s) => ({ doc_id: s.doc_id, title: files[s.doc_id].name, quote: String(s.quote ?? "").slice(0, 2000) })),
    }));
    kind = "answer";
    title = question;
    payload = { question, parts: cleanParts, files };
  } else if (body?.kind === "document" && typeof body.document_id === "string") {
    const { data: doc } = await supabase
      .from("documents")
      .select("id, title, display_name, document_type, summary, details, mime_type, file_path")
      .eq("id", body.document_id)
      .single();
    if (!doc) return fail("Document not found.", 404);
    const all = Array.isArray(doc.details) ? (doc.details as unknown[]) : [];
    const picked: number[] | null = Array.isArray(body.detail_indexes)
      ? [...new Set((body.detail_indexes as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < all.length))]
          .sort((a, b) => a - b)
      : null;
    if (picked && picked.length === 0) return fail("Pick at least one detail to share.", 400);
    kind = "document";
    // Shown without the leading "2026-06 " date, like the rest of the app.
    const name = (doc.display_name || doc.title).replace(/^\d{4}(-\d{2})?\s+/, "");
    if (picked) {
      // Only the picked details. No summary and no file link, so nothing else in the paper leaks.
      title = `${name} (${picked.length} detail${picked.length === 1 ? "" : "s"})`;
      payload = { name, type: doc.document_type, partial: true, details: picked.map((i) => all[i]) };
    } else {
      const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.file_path, seconds);
      title = name;
      payload = {
        name,
        type: doc.document_type,
        summary: doc.summary,
        details: doc.details,
        file: { mime: doc.mime_type, url: signed?.signedUrl ?? null },
      };
    }
  } else {
    return fail("Pick an answer or a document to share.", 400);
  }

  const id = crypto.randomBytes(18).toString("base64url"); // 24 random characters
  const { error } = await supabase.from("shares").insert({ id, kind, title, payload, expires_at: expiresAt });
  if (error) {
    console.error("Share save failed:", error.message);
    return fail("Couldn't create the link. Has supabase/update-10-shares.sql been run?", 500);
  }
  return NextResponse.json({ url: `${new URL(request.url).origin}/s/${id}`, expires_at: expiresAt });
}

export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please sign in first.", 401);
  const { data, error } = await supabase
    .from("shares")
    .select("id, kind, title, expires_at, revoked, views, created_at")
    .order("created_at", { ascending: false });
  if (error) return fail("Shared links aren't set up yet.", 500);
  return NextResponse.json({ shares: data });
}
