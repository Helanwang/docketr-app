// DELETE /api/account: permanently deletes the signed-in user's account and all their data.
// Order matters: remove the stored files first (the user's own storage rules allow this),
// and only if that worked, delete the account, which cascades to documents, questions, settings.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (body?.confirm !== "DELETE") {
    return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });
  }

  // 0. Make sure the account-deleting function exists BEFORE touching any files.
  const { error: checkError } = await supabase.rpc("delete_my_account", { check_only: true });
  if (checkError) {
    console.error("Account delete: function check failed:", checkError.message);
    return NextResponse.json(
      { error: "Account deletion isn't set up yet, so nothing was deleted. Run supabase/update-8-delete-account.sql in Supabase." },
      { status: 500 },
    );
  }

  // 1. All of this user's files live in a folder named after their id.
  const folder = auth.user.id;
  for (let round = 0; round < 50; round++) {
    const { data: files, error: listError } = await supabase.storage.from("documents").list(folder, { limit: 100 });
    if (listError) {
      console.error("Account delete: listing files failed:", listError.message);
      return NextResponse.json({ error: "Couldn't remove your files, so nothing was deleted. Try again." }, { status: 500 });
    }
    if (!files || files.length === 0) break;
    const { error: removeError } = await supabase.storage.from("documents").remove(files.map((f) => `${folder}/${f.name}`));
    if (removeError) {
      console.error("Account delete: removing files failed:", removeError.message);
      return NextResponse.json({ error: "Couldn't remove your files, so your account was not deleted. Try again." }, { status: 500 });
    }
  }

  // 2. Delete the account (and, by cascade, everything attached to it).
  const { error } = await supabase.rpc("delete_my_account", { check_only: false });
  if (error) {
    console.error("Account delete failed:", error.message);
    return NextResponse.json(
      { error: "Couldn't delete the account. Your files were already removed; try again." },
      { status: 500 },
    );
  }

  await supabase.auth.signOut();
  return NextResponse.json({ deleted: true });
}
