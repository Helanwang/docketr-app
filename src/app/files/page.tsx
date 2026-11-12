// The Files tab: all your documents as an automatic folder tree (area > thing > year).
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { FilesExplorer, type TreeDoc } from "../file-tree";
import { OrganizeButton } from "../organize-button";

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
    url: urlByPath.get(file_path) ?? null,
  })) as TreeDoc[];
  const unfiled = docs.filter((d) => !d.folder_path).length;

  return (
    <main className="wrap wide">
      <Header email={auth.user.email} />
      <p className="sub">
        Docketr names every document and sorts it into folders by area, thing and year. You never have to
        file anything yourself.
      </p>

      <section className="results">
        <span className="box-label">FILES ({docs.length})</span>
        {error && (
          <div className="box error">
            Folders aren&apos;t set up yet. Run supabase/update-4-folders.sql in the Supabase SQL Editor.
          </div>
        )}
        {!error && unfiled > 0 && <OrganizeButton count={unfiled} />}
        {!error && docs.length === 0 && (
          <p className="muted">Nothing here yet. Upload a document in the Documents tab and it will be filed automatically.</p>
        )}
        {!error && docs.length > 0 && <FilesExplorer docs={docs} />}
      </section>

      <Footer />
    </main>
  );
}
