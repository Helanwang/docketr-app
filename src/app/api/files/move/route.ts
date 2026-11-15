// POST /api/files/move { ids, path }: put these documents in a different folder.
// The folder can be new: folders are just the path a document is filed under.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cleanIds, cleanPath } from "@/lib/folders";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const ids = cleanIds(body?.ids);
  const path = cleanPath(body?.path);
  if (!ids || !path) return NextResponse.json({ error: "Pick a folder name (up to 3 levels)." }, { status: 400 });

  // Check rows really changed: the database silently ignores updates it doesn't allow.
  // folder_manual remembers this was your choice, so Auto-organize leaves it alone.
  // If update-15 hasn't been run yet, the column doesn't exist: just move it without the flag.
  let { data, error } = await supabase.from("documents").update({ folder_path: path, folder_manual: true }).in("id", ids).select("id");
  if (error?.code === "42703" || error?.code === "PGRST204") {
    ({ data, error } = await supabase.from("documents").update({ folder_path: path }).in("id", ids).select("id"));
  }
  if (error || !data?.length) {
    console.error("Move failed:", error?.message ?? "no rows changed");
    return NextResponse.json({ error: "Couldn't move it. Try again." }, { status: 500 });
  }
  return NextResponse.json({ moved: data.length, path });
}
