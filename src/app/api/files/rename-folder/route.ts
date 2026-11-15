// POST /api/files/rename-folder { from, to }: rename one folder (the last name in `from`).
// Every document inside it, at any depth, is re-filed. Renaming to an existing folder's name merges them.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cleanName, cleanPath } from "@/lib/folders";
import { splitArea } from "@/lib/organize";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const from = cleanPath(body?.from);
  const to = cleanName(body?.to);
  if (!from || !to) return NextResponse.json({ error: "Type a new name." }, { status: 400 });
  if (to === from[from.length - 1]) return NextResponse.json({ renamed: 0 });

  const { data: docs, error } = await supabase.from("documents").select("id, folder_path").not("folder_path", "is", null);
  if (error) return NextResponse.json({ error: "Couldn't load your documents." }, { status: 500 });

  // Match on what the Files tab shows (old combined areas already split), and save the new names.
  const depth = from.length;
  const inside = (docs ?? []).flatMap((d) => {
    const p = splitArea(d.folder_path as string[]);
    return p && from.every((part, i) => p[i] === part) ? [{ id: d.id as string, path: [...p.slice(0, depth - 1), to, ...p.slice(depth)] }] : [];
  });

  // Folders you created (they may be empty) are renamed the same way. If update-14 isn't run, skip them.
  const { data: made } = await supabase.from("folders").select("id, path");
  const madeInside = (made ?? []).flatMap((f) => {
    const p = f.path as string[];
    return from.every((part, i) => p[i] === part) ? [{ id: f.id as string, path: [...p.slice(0, depth - 1), to, ...p.slice(depth)] }] : [];
  });
  if (inside.length === 0 && madeInside.length === 0) return NextResponse.json({ error: "That folder wasn't found." }, { status: 404 });

  // A renamed folder is your own organizing, so its documents are marked as filed by hand
  // (skipped by Auto-organize). Falls back to a plain update if update-15 hasn't been run.
  const results = await Promise.all(
    inside.map(async (d) => {
      const r = await supabase.from("documents").update({ folder_path: d.path, folder_manual: true }).eq("id", d.id).select("id");
      return r.error?.code === "42703" || r.error?.code === "PGRST204"
        ? supabase.from("documents").update({ folder_path: d.path }).eq("id", d.id).select("id")
        : r;
    }),
  );
  const changed = results.filter((r) => !r.error && r.data?.length).length;
  if (changed !== inside.length) {
    console.error("Rename: only", changed, "of", inside.length, "documents changed");
    return NextResponse.json({ error: `Only ${changed} of ${inside.length} documents could be renamed. Try again.` }, { status: 500 });
  }

  for (const f of madeInside) {
    // If a folder with the new name already exists, the two simply merge.
    const { error: e } = await supabase.from("folders").update({ path: f.path }).eq("id", f.id);
    if (e?.code === "23505") await supabase.from("folders").delete().eq("id", f.id);
    else if (e) console.error("Rename folder row failed:", e.message);
  }
  return NextResponse.json({ renamed: changed + madeInside.length });
}
