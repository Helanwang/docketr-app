// POST /api/organize
// Files and renames the signed-in user's older documents that don't have a folder yet.
import { NextResponse } from "next/server";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { organizeFromSummary, toFolderPath, topicsHint } from "@/lib/organize";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST() {
  if (!process.env.ANTHROPIC_API_KEY || !supabaseConfigured) {
    return NextResponse.json({ error: "Setup isn't finished. See README.md." }, { status: 500 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { data: all, error } = await supabase
    .from("documents")
    .select("id, title, document_type, summary, details, folder_path")
    .order("created_at", { ascending: true });
  if (error) {
    return NextResponse.json({ error: "Couldn't load documents. Did you run supabase/update-4-folders.sql?" }, { status: 500 });
  }

  const todo = (all ?? []).filter((d) => !d.folder_path).slice(0, 25);
  const known: (string[] | null)[] = (all ?? []).map((d) => d.folder_path as string[] | null);
  let done = 0;
  let firstError = "";
  for (const d of todo) {
    try {
      const o = await organizeFromSummary(d, topicsHint(known));
      const path = toFolderPath(o);
      const { data: changed, error: upErr } = await supabase
        .from("documents")
        .update({ display_name: o.display_name, folder_path: path })
        .eq("id", d.id)
        .select("id");
      if (upErr || !changed?.length) {
        // Zero rows changed with no error means the database's rules blocked the update.
        const why = upErr?.message ?? "the database blocked the update. Run supabase/update-5-allow-update.sql.";
        console.error("Organize: saving failed:", why);
        firstError ||= `Couldn't save: ${why}`;
      } else {
        known.push(path);
        done++;
      }
    } catch (e) {
      // Skip this one; the button will still be there to try again.
      const msg = e instanceof Error ? e.message : "unknown error";
      console.error("Organize: Claude step failed:", msg);
      firstError ||= msg;
    }
  }
  if (done === 0 && todo.length > 0) {
    return NextResponse.json({ error: `Couldn't organize: ${firstError || "unknown error"}` }, { status: 500 });
  }
  return NextResponse.json({ organized: done, remaining: Math.max(0, (all ?? []).filter((d) => !d.folder_path).length - done) });
}
