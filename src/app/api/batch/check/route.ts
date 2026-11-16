// POST /api/batch/check
// Files any of your half-price batch readings that have finished: each finished reading becomes
// a saved document, exactly like an instant upload. Called by the Documents page while files
// are waiting (and, once Docketr is online, by a scheduled job too).

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parseBatchRead } from "@/lib/extract";
import { saveDocument } from "@/lib/save-document";
import { costOf } from "@/lib/cost";
import { recordCost } from "@/lib/claude";

export const runtime = "nodejs";
export const maxDuration = 120;

type Pending = { id: string; file_path: string; file_name: string; mime_type: string; batch_id: string | null; mode: string; full_text: string | null };

export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { data: rows, error } = await supabase
    .from("pending_uploads")
    .select("id, file_path, file_name, mime_type, batch_id, mode, full_text")
    .eq("status", "reading");
  if (error) return NextResponse.json({ error: "Batch uploads aren't set up yet." }, { status: 500 });
  const waiting = (rows ?? []) as Pending[];
  if (waiting.length === 0) return NextResponse.json({ waiting: 0, filed: 0, failed: 0 });

  const client = new Anthropic();
  let filed = 0;
  let failed = 0;
  const markFailed = async (id: string, message: string) => {
    failed++;
    await supabase.from("pending_uploads").update({ status: "failed", error: message }).eq("id", id);
  };

  for (const batchId of [...new Set(waiting.map((r) => r.batch_id).filter(Boolean))] as string[]) {
    const batch = await client.beta.messages.batches.retrieve(batchId);
    if (batch.processing_status !== "ended") continue; // still reading
    const byId = new Map(waiting.filter((r) => r.batch_id === batchId).map((r) => [r.id, r]));
    for await (const result of await client.beta.messages.batches.results(batchId)) {
      const row = byId.get(result.custom_id);
      if (!row) continue;
      byId.delete(row.id);
      if (result.result.type !== "succeeded") {
        await markFailed(row.id, "Claude couldn't read this file. Try uploading it again.");
        continue;
      }
      // Claim the file first: two checks running at once (two open tabs, or a tab plus the
      // scheduled job) must not both save it. Only the check whose delete removes the row saves.
      const { data: claimed } = await supabase
        .from("pending_uploads")
        .delete()
        .eq("id", row.id)
        .eq("status", "reading")
        .select("id");
      if (!claimed?.length) continue; // another check already took it
      // Log what this reading cost (batch reads are half price). Only the check that claimed it logs it.
      await recordCost(supabase, "upload", costOf(result.result.message.model, result.result.message.usage, { batch: true }), 1);
      const putBackAsFailed = async (message: string) => {
        failed++;
        await supabase.from("pending_uploads").insert({
          id: row.id,
          file_path: row.file_path,
          file_name: row.file_name,
          mime_type: row.mime_type,
          batch_id: batchId,
          mode: row.mode,
          full_text: row.full_text,
          status: "failed",
          error: message,
        });
      };
      try {
        const details = parseBatchRead(result.result.message, row.mode, row.full_text);
        const saved = await saveDocument(supabase, { filePath: row.file_path, fileName: row.file_name, mimeType: row.mime_type }, details);
        if ("error" in saved) await putBackAsFailed("Read, but saving failed. Try again.");
        else filed++;
      } catch {
        await putBackAsFailed("Claude couldn't finish reading this file. Try uploading it again.");
      }
    }
    // Anything in this batch with no result at all.
    for (const row of byId.values()) await markFailed(row.id, "This file wasn't read. Try uploading it again.");
  }

  const { count } = await supabase.from("pending_uploads").select("id", { count: "exact", head: true }).eq("status", "reading");
  return NextResponse.json({ waiting: count ?? 0, filed, failed });
}
