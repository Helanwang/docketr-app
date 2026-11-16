// The Files tab: all your documents as an automatic folder tree (area > thing > year).
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { FilesExplorer, type TreeDoc } from "../file-tree";
import { OrganizeButton } from "../organize-button";
import { AutoOrganize } from "../auto-organize";
import { AREAS, splitArea } from "@/lib/organize";

export const dynamic = "force-dynamic";

export default async function FilesPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data, error } = await supabase
    .from("documents")
    .select("id, title, display_name, document_type, details, created_at, folder_path, mime_type, file_path")
    .order("created_at", { ascending: false });

  // One short-lived (1 hour) private link per file, so the preview pane can show the original.
  const rows = data ?? [];
  const { data: links } = rows.length
    ? await supabase.storage.from("documents").createSignedUrls(rows.map((r) => r.file_path), 3600)
    : { data: [] };
  const urlByPath = new Map((links ?? []).map((l) => [l.path, l.signedUrl]));
  const docs: TreeDoc[] = rows.map(({ file_path, ...r }) => ({
    ...r,
    folder_path: splitArea(r.folder_path),
    url: urlByPath.get(file_path) ?? null,
  })) as TreeDoc[];
  // Folders you made yourself (may be empty). No table yet means update-14 hasn't been run.
  const { data: madeRows, error: foldersError } = await supabase.from("folders").select("path");
  const made = foldersError ? [] : (madeRows ?? []).map((f) => f.path as string[]);
  const unfiled = docs.filter((d) => !d.folder_path).length;

  return (
    <main className="wrap wide">
      <Header email={auth.user.email} />
      <h1 className="page-title">Your files</h1>
      <p className="sub">
        Docketr names every document and sorts it into folders by area, thing and year. You never have to
        file anything yourself, but you can: drag a document onto a folder, or click it and choose Move to…. Double-click or right-click a folder to rename it.
      </p>

      <section className="results">
        <div className="files-bar">
          <span className="box-label">FILES ({docs.length})</span>
          {!error && docs.length > 0 && <AutoOrganize count={docs.length} />}
        </div>
        {error && (
          <div className="box error">
            Folders aren&apos;t set up yet. Run supabase/update-4-folders.sql in the Supabase SQL Editor.
          </div>
        )}
        {!error && unfiled > 0 && <OrganizeButton count={unfiled} />}
        {!error && docs.length === 0 && (
          <p className="muted">Nothing here yet. Upload a document in the Documents tab and it will be filed automatically.</p>
        )}
        {!error && docs.length > 0 && <FilesExplorer docs={docs} areas={[...AREAS]} made={made} foldersReady={!foldersError} />}
      </section>

      <Footer />
    </main>
  );
}
