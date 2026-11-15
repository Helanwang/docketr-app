// POST /api/extract-batch   (form data: one or more "file" fields, up to 10)
// Several files at once: each original is saved privately right away, and the reading is sent
// to Anthropic's batch service at half price. Results are filed later by /api/batch/check.

import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { buildBatchRead, SUPPORTED_TYPES, type SupportedType } from "@/lib/extract";
import { createClient } from "@/lib/supabase/server";
import { topicsHint } from "@/lib/organize";
import { FREE_LIMIT, getPlan } from "@/lib/plan";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 10;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please sign in first.", 401);

  const form = await request.formData();
  const files = form.getAll("file").filter((f): f is File => f instanceof File);
  if (files.length === 0) return fail("No files received.", 400);
  if (files.length > MAX_FILES) return fail(`Up to ${MAX_FILES} files at a time.`, 400);
  for (const f of files) {
    if (!SUPPORTED_TYPES.includes(f.type as SupportedType)) return fail(`${f.name}: Docketr reads photos (JPG, PNG, WebP) and PDFs.`, 400);
    if (f.size > MAX_BYTES) return fail(`${f.name} is over 20 MB.`, 400);
  }

  // Free plan: saved documents + files already waiting + these must fit in the limit.
  if ((await getPlan(auth.user)).kind === "free") {
    const [{ count: saved }, { count: waiting }] = await Promise.all([
      supabase.from("documents").select("id", { count: "exact", head: true }),
      supabase.from("pending_uploads").select("id", { count: "exact", head: true }).eq("status", "reading"),
    ]);
    if ((saved ?? 0) + (waiting ?? 0) + files.length > FREE_LIMIT) {
      return fail(`The free plan keeps up to ${FREE_LIMIT} documents. Upgrade to Docketr Plus in Settings (Plan) for unlimited.`, 403);
    }
  }

  const { data: existing } = await supabase.from("documents").select("folder_path");
  const hint = topicsHint((existing ?? []).map((r) => r.folder_path as string[] | null));

  // 1. Save each original privately and prepare its reading request.
  const prepared: { id: string; filePath: string; requestParams: Awaited<ReturnType<typeof buildBatchRead>> ; file: File }[] = [];
  for (const file of files) {
    const bytes = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    const filePath = `${auth.user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: upErr } = await supabase.storage.from("documents").upload(filePath, bytes, { contentType: file.type });
    if (upErr) return fail(`Saving ${file.name} failed.`, 500);
    prepared.push({ id: crypto.randomUUID(), filePath, file, requestParams: await buildBatchRead(bytes, file.type as SupportedType, hint) });
  }

  // 2. Remember each waiting file (so the Documents page can show "Being filed").
  const { error: rowErr } = await supabase.from("pending_uploads").insert(
    prepared.map((p) => ({
      id: p.id,
      file_path: p.filePath,
      file_name: p.file.name,
      mime_type: p.file.type,
      mode: p.requestParams.mode,
      full_text: p.requestParams.fullText,
    })),
  );
  if (rowErr) {
    await supabase.storage.from("documents").remove(prepared.map((p) => p.filePath));
    console.error("Pending save failed:", rowErr.message);
    const detail = process.env.NODE_ENV !== "production" ? ` (${rowErr.message})` : "";
    return fail(`Batch uploads aren't set up yet. Run supabase/update-11-pending-uploads.sql in Supabase.${detail}`, 500);
  }

  // (Test-only: `dry_run` checks the saves work, then undoes them without calling Claude.)
  if (process.env.NODE_ENV !== "production" && form.get("dry_run") === "1") {
    await supabase.from("pending_uploads").delete().in("id", prepared.map((p) => p.id));
    await supabase.storage.from("documents").remove(prepared.map((p) => p.filePath));
    return NextResponse.json({ dryRun: true, wouldWait: prepared.length });
  }

  // 3. Send all readings as one half-price batch.
  try {
    const client = new Anthropic();
    const batch = await client.beta.messages.batches.create({
      requests: prepared.map((p) => ({ custom_id: p.id, params: p.requestParams.params })),
    });
    await supabase.from("pending_uploads").update({ batch_id: batch.id }).in("id", prepared.map((p) => p.id));
    return NextResponse.json({ waiting: prepared.length });
  } catch (e) {
    console.error("Batch create failed:", e instanceof Error ? e.message : e);
    await supabase.from("pending_uploads").delete().in("id", prepared.map((p) => p.id));
    await supabase.storage.from("documents").remove(prepared.map((p) => p.filePath));
    const credit = e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message);
    return fail(credit ? "Docketr's Claude credit has run out." : "Couldn't send the files to be read. Try again.", credit ? 402 : 502);
  }
}
