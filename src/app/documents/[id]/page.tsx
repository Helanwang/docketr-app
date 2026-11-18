// One saved document: the original beside the details Claude found.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Header, type DetailItem } from "../../detail";
import { KeyDetails } from "../../key-details";
import { ShareButton } from "../../share-button";
import { DeleteButton } from "./delete-button";
import { downloadName, splitArea } from "@/lib/organize";
import { alwaysDated, splitName } from "@/lib/doc-name";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  // RLS: someone else's document id simply returns nothing.
  const { data: doc } = await supabase.from("documents").select("*").eq("id", id).single();
  if (!doc) notFound();

  // Private file: make a link that works for one hour.
  const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.file_path, 3600);
  // Same file, but it downloads under the clean name Docketr gave it.
  const fileName = downloadName(doc.display_name, doc.title, doc.mime_type);
  const { data: download } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.file_path, 3600, { download: fileName });
  const folder = splitArea(doc.folder_path as string[] | null);
  const details = doc.details as DetailItem[];
  const isImage = doc.mime_type.startsWith("image/");
  // Name first; the date in brackets only for school and tax papers, like Folders (Helan, 2026-11-17).
  const name = splitName(doc.display_name || doc.title, details as { label?: string; value?: string }[]);
  const shownName = name.date && alwaysDated(folder) ? `${name.name} (${name.date})` : name.name;

  return (
    <main className="wrap doc-page">
      <Header email={auth.user.email} />
      <Link href="/" className="link">← All documents</Link>

      <section className="results">
        <div className="box">
          {/* The type label and folder path were removed to keep the top clean (Helan, 2026-11-17). */}
          {/* A small "Original ↗" link sits beside the name instead of its own line (Helan, 2026-11-18). */}
          <div className="doc-title">
            <h2>{shownName}</h2>
            {signed?.signedUrl && (
              <a className="link doc-original" href={signed.signedUrl} target="_blank" rel="noreferrer">Original ↗</a>
            )}
          </div>
          <p>{doc.summary}</p>
          {signed?.signedUrl && isImage && (
            // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
            <img src={signed.signedUrl} alt="Your uploaded document" className="preview" />
          )}
        </div>

        <KeyDetails details={details} />

        {/* One quiet row instead of three big pieces (Helan, 2026-11-18). Share and Delete
            still open their panels below the row. */}
        <div className="doc-actions">
          {download?.signedUrl && (
            <a className="link" href={download.signedUrl} title={`Downloads as ${fileName}`}>Download</a>
          )}
          <ShareButton target={{ kind: "document", documentId: doc.id, name: doc.display_name || doc.title }} />
          <DeleteButton id={doc.id} />
        </div>
      </section>
    </main>
  );
}
