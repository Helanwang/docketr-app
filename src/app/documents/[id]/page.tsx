// One saved document: the original beside the details Claude found.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Detail, Header, type DetailItem } from "../../detail";
import { DeleteButton } from "./delete-button";
import { downloadName } from "@/lib/organize";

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
  const folder = (doc.folder_path as string[] | null) ?? null;
  const details = doc.details as DetailItem[];
  const deadlines = details.filter((d) => d.kind === "deadline");
  const others = details.filter((d) => d.kind !== "deadline");
  const isImage = doc.mime_type.startsWith("image/");

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <Link href="/" className="link">← All documents</Link>

      <section className="results">
        <div className="box">
          <span className="box-label">{doc.document_type.toUpperCase()}</span>
          {folder && <span className="crumbs">{folder.join(" › ")}</span>}
          <h2>{doc.display_name || doc.title}</h2>
          <p>{doc.summary}</p>
          {signed?.signedUrl && isImage && (
            // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
            <img src={signed.signedUrl} alt="Your uploaded document" className="preview" />
          )}
          {signed?.signedUrl && !isImage && (
            <p><a className="link" href={signed.signedUrl} target="_blank" rel="noreferrer">Open the original PDF ↗</a></p>
          )}
        </div>

        {deadlines.length > 0 && (
          <div className="box">
            <span className="box-label">COMING UP</span>
            {deadlines.map((d, i) => <Detail key={i} d={d} />)}
          </div>
        )}

        <div className="box">
          <span className="box-label">KEY DETAILS</span>
          {others.length === 0 && <p className="muted">No other details found.</p>}
          {others.map((d, i) => <Detail key={i} d={d} />)}
        </div>

        <div className="actions">
          {download?.signedUrl && (
            <a className="btn" href={download.signedUrl}>Download as {fileName}</a>
          )}
          <DeleteButton id={doc.id} />
        </div>
      </section>
    </main>
  );
}
