// Saves one read document (its details) to the database. The original file must already be in
// private storage at filePath. Used by both instant uploads and batch (half-price) uploads.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocumentDetails } from "@/lib/extract";
import { toFolderPath } from "@/lib/organize";

export async function saveDocument(
  supabase: SupabaseClient,
  file: { filePath: string; fileName: string; mimeType: string },
  details: DocumentDetails,
): Promise<{ id: string } | { error: string }> {
  const fields = {
    file_path: file.filePath,
    file_name: file.fileName,
    mime_type: file.mimeType,
    title: details.title,
    document_type: details.document_type,
    summary: details.summary,
    full_text: details.full_text,
    display_name: details.display_name,
    folder_path: toFolderPath(details),
    details: details.details,
  };
  let { data: row, error } = await supabase
    .from("documents")
    .insert({ ...fields, one_liner: details.one_liner, about: details.about })
    .select("id")
    .single();
  // If update-19 (the about column) hasn't been run yet, save without it.
  if (error?.message.includes("about")) {
    ({ data: row, error: error } = await supabase.from("documents").insert({ ...fields, one_liner: details.one_liner }).select("id").single());
  }
  // If update-9 (the one_liner column) hasn't been run yet, save without it.
  if (error?.message.includes("one_liner")) {
    ({ data: row, error } = await supabase.from("documents").insert(fields).select("id").single());
  }
  if (error || !row) return { error: error?.message ?? "Save failed" };
  return { id: row.id as string };
}
