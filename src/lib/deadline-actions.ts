// Mark a deadline done, snooze it, or re-open it. Used by the Reminders page (signed in, so the
// database's own privacy rules apply) and by the one-click email page (signed link, service key).

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, today } from "@/lib/reminders";

export const ACTIONS = ["done", "snooze1", "snooze7", "reopen"] as const;
export type DeadlineAction = (typeof ACTIONS)[number];

export const isAction = (a: unknown): a is DeadlineAction => ACTIONS.includes(a as DeadlineAction);
export const isKey = (k: unknown): k is string => typeof k === "string" && /^\d{1,4}$/.test(k);
export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// Returns an error message, or null when it worked.
export async function applyAction(
  db: SupabaseClient,
  docId: string,
  key: string,
  action: DeadlineAction,
): Promise<string | null> {
  const now = today();
  if (action === "reopen") {
    const { error } = await db.from("deadline_status").delete().eq("document_id", docId).eq("detail_key", key);
    if (error) return error.message;
  } else {
    const row =
      action === "done"
        ? { status: "done", snoozed_until: null }
        : { status: "snoozed", snoozed_until: addDays(now, action === "snooze1" ? 1 : 7) };
    const { data, error } = await db
      .from("deadline_status")
      .upsert({ document_id: docId, detail_key: key, ...row, updated_at: new Date().toISOString() })
      .select("document_id");
    if (error) return error.message;
    if (!data?.length) return "Couldn't save that.";
  }
  // Snoozing or re-opening starts the reminders fresh, so the next one can go out.
  if (action !== "done") {
    await db.from("reminders_sent").delete().eq("document_id", docId).eq("detail_key", key);
  }
  return null;
}
