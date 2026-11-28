// The back-end door the upload page knocks on: POST /api/extract
// Checks who is signed in, reads the file with Claude, then saves the original
// (private storage) and the details (database) under that user only.

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { readDocument, SUPPORTED_TYPES, type SupportedType } from "@/lib/extract";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { toFolderPath, topicsHint } from "@/lib/organize";
import { getPlan } from "@/lib/plan";
import { takeQuota } from "@/lib/usage";
import { CostTally, recordCost } from "@/lib/claude";
import { logError } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 120; // reading a long PDF can take a minute

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return fail("No Claude API key yet. Add ANTHROPIC_API_KEY to .env.local, then restart the app.", 500);
  }

  if (!supabaseConfigured) return fail("Supabase isn't connected yet. See README.md.", 500);
  // Timing log (added 2026-11-27 to find out why an upload felt slow): one line per upload in the server
  // terminal, with the time each step finished. Only sizes and times are logged, never document contents.
  const t0 = Date.now();
  const marks: string[] = [];
  const mark = (label: string) => marks.push(`${label} ${Date.now() - t0}ms`);
  const logTimes = (outcome: string) => console.log(`[upload-timing] ${outcome}: ${marks.join(" -> ")}`);
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  mark("signed-in");
  if (!auth.user) return fail("Please sign in first.", 401);
  // Failures after sign-in go into the error log for the daily summary (lib/errors.ts).
  const failLog = async (message: string, status: number) => { await logError(supabase, "upload", message, status, (form.get("file") as File | null)?.type); return fail(message, status); };

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return failLog("No file received.", 400);
  if (!SUPPORTED_TYPES.includes(file.type as SupportedType)) {
    return failLog("Docketr reads photos (JPG, PNG, WebP) and PDFs. iPhone HEIC photos: export as JPG first.", 400);
  }
  if (file.size > MAX_BYTES) return failLog("That file is over 20 MB. Try a smaller photo or PDF.", 400);

  // A plan is needed, and the upload limit applies. Checked before Claude reads anything,
  // so a blocked upload costs nothing.
  const quota = await takeQuota(supabase, await getPlan(auth.user), "upload");
  mark("plan+credits");
  if (!quota.ok) return failLog(quota.message, quota.status);

  const bytes = Buffer.from(await file.arrayBuffer());
  mark(`file received (${file.type}, ${Math.round(file.size / 1024)} KB)`);

  try {
    // Existing folders, so related papers get filed together (same apartment, same car).
    const { data: existing } = await supabase.from("documents").select("folder_path");
    const hint = topicsHint((existing ?? []).map((r) => r.folder_path as string[] | null));
    mark("folders");
    // Text PDFs: free text copy + short details. Photos and scans: Claude reads the file.
    // The real dollar cost of reading this file is logged (even if the read fails part-way).
    const tally = new CostTally();
    let details: Awaited<ReturnType<typeof readDocument>>["details"];
    try {
      ({ details } = await tally.run(() => readDocument(bytes, file.type as SupportedType, hint)));
    } finally {
      await tally.settle();
      await recordCost(supabase, "upload", tally.usd, tally.calls);
      mark(`read by Claude (${tally.calls} call${tally.calls === 1 ? "" : "s"})`);
    }

    // Each user's files live in their own folder: <user id>/<random id>-<name>
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    const filePath = `${auth.user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(filePath, bytes, { contentType: file.type });
    mark("file saved to storage");
    if (uploadError) {
      console.error("Storage upload failed:", uploadError.message);
      return failLog("Claude read it, but saving the file failed. Check the Supabase setup in README.md.", 500);
    }

    const fields = {
      file_path: filePath,
      file_name: file.name,
      mime_type: file.type,
      title: details.title,
      document_type: details.document_type,
      summary: details.summary,
      full_text: details.full_text,
      display_name: details.display_name,
      folder_path: toFolderPath(details),
      details: details.details,
    };
    let { data: row, error: insertError } = await supabase
      .from("documents")
      .insert({ ...fields, one_liner: details.one_liner, about: details.about })
      .select("id")
      .single();
    // If update-19 (the about column) hasn't been run yet, save without it.
    if (insertError?.message.includes("about")) {
      ({ data: row, error: insertError } = await supabase.from("documents").insert({ ...fields, one_liner: details.one_liner }).select("id").single());
    }
    // If update-9 (the one_liner column) hasn't been run yet, save without it.
    if (insertError?.message.includes("one_liner")) {
      ({ data: row, error: insertError } = await supabase.from("documents").insert(fields).select("id").single());
    }
    if (insertError || !row) {
      console.error("Save failed:", insertError?.message);
      await supabase.storage.from("documents").remove([filePath]);
      const detail = process.env.NODE_ENV !== "production" ? ` (${insertError?.message})` : "";
      return failLog(`Claude read it, but saving the details failed. Check the Supabase setup in README.md.${detail}`, 500);
    }
    mark("details saved");
    logTimes("done");
    return NextResponse.json({ id: row.id });
  } catch (error) {
    logTimes("failed");
    // Log only the error type, never the document's contents.
    if (error instanceof Anthropic.AuthenticationError) {
      return failLog("The Claude API key was rejected. Check it in .env.local.", 500);
    } else if (error instanceof Anthropic.RateLimitError) {
      return failLog("Too many requests right now. Wait a minute and try again.", 429);
    } else if (error instanceof Anthropic.BadRequestError) {
      console.error("Claude bad request:", error.message);
      return failLog("Claude couldn't open this file. Is it a readable photo or PDF? (If your credit balance is empty, that shows up here too.)", 400);
    } else if (error instanceof Anthropic.APIError) {
      console.error(`Claude API error ${error.status}`);
      return failLog("Claude had a problem. Try again in a moment.", 502);
    }
    const message = error instanceof Error ? error.message : "Something went wrong.";
    return failLog(message, 500);
  }
}
