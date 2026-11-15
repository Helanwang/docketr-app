// The back-end door the upload page knocks on: POST /api/extract
// Checks who is signed in, reads the file with Claude, then saves the original
// (private storage) and the details (database) under that user only.

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { readDocument, SUPPORTED_TYPES, type SupportedType } from "@/lib/extract";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { toFolderPath, topicsHint } from "@/lib/organize";
import { FREE_LIMIT, getPlan } from "@/lib/plan";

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
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("Please sign in first.", 401);

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return fail("No file received.", 400);
  if (!SUPPORTED_TYPES.includes(file.type as SupportedType)) {
    return fail("Docketr reads photos (JPG, PNG, WebP) and PDFs. iPhone HEIC photos: export as JPG first.", 400);
  }
  if (file.size > MAX_BYTES) return fail("That file is over 20 MB. Try a smaller photo or PDF.", 400);

  // Free plan limit, checked before Claude reads anything (so no API cost for blocked uploads).
  const limited = (await getPlan(auth.user)).kind === "free"; // Plus and owner accounts are unlimited
  if (limited) {
    const { count } = await supabase.from("documents").select("id", { count: "exact", head: true });
    if ((count ?? 0) >= FREE_LIMIT) {
      return fail(
        `The free plan keeps up to ${FREE_LIMIT} documents. Upgrade to Docketr Plus in Settings (Plan) for unlimited.`,
        403,
      );
    }
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  try {
    // Existing folders, so related papers get filed together (same apartment, same car).
    const { data: existing } = await supabase.from("documents").select("folder_path");
    const hint = topicsHint((existing ?? []).map((r) => r.folder_path as string[] | null));
    // Text PDFs: free text copy + short details. Photos and scans: Claude reads the file.
    const { details } = await readDocument(bytes, file.type as SupportedType, hint);

    // Each user's files live in their own folder: <user id>/<random id>-<name>
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    const filePath = `${auth.user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(filePath, bytes, { contentType: file.type });
    if (uploadError) {
      console.error("Storage upload failed:", uploadError.message);
      return fail("Claude read it, but saving the file failed. Check the Supabase setup in README.md.", 500);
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
      .insert({ ...fields, one_liner: details.one_liner })
      .select("id")
      .single();
    // If update-9 (the one_liner column) hasn't been run yet, save without it.
    if (insertError?.message.includes("one_liner")) {
      ({ data: row, error: insertError } = await supabase.from("documents").insert(fields).select("id").single());
    }
    if (insertError || !row) {
      console.error("Save failed:", insertError?.message);
      await supabase.storage.from("documents").remove([filePath]);
      const detail = process.env.NODE_ENV !== "production" ? ` (${insertError?.message})` : "";
      return fail(`Claude read it, but saving the details failed. Check the Supabase setup in README.md.${detail}`, 500);
    }
    // Second check: several files read at once can all pass the first check together.
    // If this save pushed a free account over the limit, undo it.
    if (limited) {
      const { count } = await supabase.from("documents").select("id", { count: "exact", head: true });
      if ((count ?? 0) > FREE_LIMIT) {
        await supabase.from("documents").delete().eq("id", row.id);
        await supabase.storage.from("documents").remove([filePath]);
        return fail(
          `The free plan keeps up to ${FREE_LIMIT} documents. Upgrade to Docketr Plus in Settings (Plan) for unlimited.`,
          403,
        );
      }
    }
    return NextResponse.json({ id: row.id });
  } catch (error) {
    // Log only the error type, never the document's contents.
    if (error instanceof Anthropic.AuthenticationError) {
      return fail("The Claude API key was rejected. Check it in .env.local.", 500);
    } else if (error instanceof Anthropic.RateLimitError) {
      return fail("Too many requests right now. Wait a minute and try again.", 429);
    } else if (error instanceof Anthropic.BadRequestError) {
      console.error("Claude bad request:", error.message);
      return fail("Claude couldn't open this file. Is it a readable photo or PDF? (If your credit balance is empty, that shows up here too.)", 400);
    } else if (error instanceof Anthropic.APIError) {
      console.error(`Claude API error ${error.status}`);
      return fail("Claude had a problem. Try again in a moment.", 502);
    }
    const message = error instanceof Error ? error.message : "Something went wrong.";
    return fail(message, 500);
  }
}
