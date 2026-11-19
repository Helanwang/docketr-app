// Logs a failed upload or question for the daily summary (supabase/update-20-errors.sql).
// Saves only the message the person saw and the file type, never document contents or question text.
// Never throws: if the table isn't there yet, the app carries on as before.
import type { SupabaseClient } from "@supabase/supabase-js";

export async function logError(
  supabase: SupabaseClient,
  kind: "upload" | "question" | "other",
  message: string,
  status: number,
  fileType?: string,
): Promise<void> {
  if (status === 401) return; // signed out: no user to log against
  try {
    await supabase.from("app_errors").insert({ kind, message: message.slice(0, 500), status, file_type: fileType ?? null });
  } catch {
    // ignore: logging must never break an upload or a question
  }
}
