// POST /api/organize
//   {}                          files and names the signed-in user's documents that have no folder yet.
//   { all: true, offset: 0 }    Auto-organize: re-sorts documents into folders, 10 per call (the page
//                               keeps calling with the next offset). Documents you filed by hand are skipped,
//                               and file names are left as they are.
import { NextResponse } from "next/server";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { organizeFromSummary, splitArea, toFolderPath, topicsHint } from "@/lib/organize";

export const runtime = "nodejs";
export const maxDuration = 120;

const BATCH = 10; // documents per call in Auto-organize mode
const PARALLEL = 4; // Claude calls at once

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY || !supabaseConfigured) {
    return NextResponse.json({ error: "Setup isn't finished. See README.md." }, { status: 500 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const everything = body?.all === true;
  const offset = Number.isInteger(body?.offset) && body.offset >= 0 ? (body.offset as number) : 0;

  const { data: all, error } = await supabase
    .from("documents")
    .select(everything ? "id, title, document_type, summary, details, folder_path, folder_manual" : "id, title, document_type, summary, details, folder_path")
    .order("created_at", { ascending: true });
  if (error) {
    // 42703 = column missing: Auto-organize needs update-15 so it can protect hand-filed documents.
    const needs = everything && error.code === "42703" ? "supabase/update-15-manual-folders.sql" : "supabase/update-4-folders.sql";
    return NextResponse.json({ error: `Couldn't load documents. Did you run ${needs}?` }, { status: 500 });
  }
  type Row = { id: string; title: string; document_type: string; summary: string; details: unknown; folder_path: string[] | null; folder_manual?: boolean };
  const rows = (all ?? []) as unknown as Row[];

  // Which documents to sort in this call.
  const pool = everything ? rows.filter((d) => !d.folder_manual) : rows.filter((d) => !d.folder_path);
  const todo = everything ? pool.slice(offset, offset + BATCH) : pool.slice(0, 25);
  const known: (string[] | null)[] = rows.map((d) => splitArea(d.folder_path));

  let done = 0;
  let unchanged = 0;
  let firstError = "";
  async function one(d: Row) {
    try {
      const o = await organizeFromSummary(d, topicsHint(known));
      const path = toFolderPath(o);
      // Auto-organize only moves the document. Old documents keep their names; new ones get a name too.
      const patch = everything ? { folder_path: path } : { display_name: o.display_name, folder_path: path };
      const same = d.folder_path && splitArea(d.folder_path)?.join("\u0001") === path.join("\u0001");
      if (everything && same) {
        unchanged++;
        return;
      }
      const { data: changed, error: upErr } = await supabase.from("documents").update(patch).eq("id", d.id).select("id");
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
  for (let i = 0; i < todo.length; i += PARALLEL) await Promise.all(todo.slice(i, i + PARALLEL).map(one));

  if (everything) {
    if (done + unchanged === 0 && todo.length > 0) {
      return NextResponse.json({ error: `Couldn't organize: ${firstError || "unknown error"}` }, { status: 500 });
    }
    const next = offset + todo.length;
    return NextResponse.json({ organized: done, unchanged, total: pool.length, next, finished: next >= pool.length, skippedByHand: rows.length - pool.length, failed: todo.length - done - unchanged });
  }
  if (done === 0 && todo.length > 0) {
    return NextResponse.json({ error: `Couldn't organize: ${firstError || "unknown error"}` }, { status: 500 });
  }
  return NextResponse.json({ organized: done, remaining: Math.max(0, rows.filter((d) => !d.folder_path).length - done) });
}
