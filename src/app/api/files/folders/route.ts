// POST /api/files/folders { path }   makes a new (empty) folder.
// DELETE /api/files/folders { path } removes an empty folder. Folders with documents or sub-folders stay.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cleanPath } from "@/lib/folders";
import { splitArea } from "@/lib/organize";

const SETUP = "Couldn't save. Did you run supabase/update-14-folders.sql?";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const path = cleanPath((await request.json().catch(() => null))?.path);
  if (!path) return NextResponse.json({ error: "Type a folder name (up to 3 levels deep)." }, { status: 400 });

  const { error } = await supabase.from("folders").upsert({ user_id: auth.user.id, path }, { onConflict: "user_id,path", ignoreDuplicates: true });
  if (error) {
    console.error("Create folder failed:", error.message);
    return NextResponse.json({ error: SETUP }, { status: 500 });
  }
  return NextResponse.json({ created: path });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const path = cleanPath((await request.json().catch(() => null))?.path);
  if (!path) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const within = (p: string[] | null) => !!p && path.every((part, i) => p[i] === part);
  const [{ data: docs }, { data: folders, error }] = await Promise.all([
    supabase.from("documents").select("folder_path").not("folder_path", "is", null),
    supabase.from("folders").select("id, path"),
  ]);
  if (error) return NextResponse.json({ error: SETUP }, { status: 500 });
  if ((docs ?? []).some((d) => within(splitArea(d.folder_path as string[])))) {
    return NextResponse.json({ error: "This folder has documents in it. Move them out first." }, { status: 409 });
  }
  const mine = (folders ?? []).filter((f) => within(f.path as string[]));
  if (mine.some((f) => (f.path as string[]).length > path.length)) {
    return NextResponse.json({ error: "This folder has folders inside it. Remove those first." }, { status: 409 });
  }
  const { data: gone, error: delErr } = await supabase.from("folders").delete().in("id", mine.map((f) => f.id as string)).select("id");
  if (delErr || (mine.length > 0 && !gone?.length)) return NextResponse.json({ error: "Couldn't remove it. Try again." }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
