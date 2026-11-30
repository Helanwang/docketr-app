// The Map tab: an editing board. You pick which of your documents go on it and draw and name the
// connections yourself. Each card shows the real document (a picture of the file, its summary and
// key details). Demo version: the board is saved in this browser only.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { DocMap, type MapDoc } from "./doc-map";
import { pickKeyDetails } from "./pick";

export const dynamic = "force-dynamic";

export default async function MapPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: docs } = await supabase
    .from("documents")
    .select("id, title, display_name, about, summary, mime_type, file_path, details, folder_path, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = docs ?? [];
  // Private links to the real files, made in one batch (they work for an hour, like the document page).
  const { data: signed } = rows.length
    ? await supabase.storage.from("documents").createSignedUrls(rows.map((r) => r.file_path), 3600)
    : { data: [] };
  const urlOf = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const library: MapDoc[] = rows.map((d) => ({
    id: d.id,
    name: d.display_name || d.title,
    about: (d.about || d.summary || "") as string,
    folder: ((d.folder_path as string[] | null) ?? []).slice(0, 2).join(" › ") || "Unfiled",
    mime: d.mime_type,
    url: urlOf.get(d.file_path) ?? null,
    details: pickKeyDetails(d.details, 3),
    href: `/documents/${d.id}`,
  }));

  // The board is a full-screen whiteboard beside the menu, so there is no page wrapper here.
  return (
    <>
      <Header email={auth.user.email} />
      <DocMap library={library} storageKey={`docketr-whiteboard-${auth.user.id}`} empty="Upload a document and it will show up here." />
    </>
  );
}
