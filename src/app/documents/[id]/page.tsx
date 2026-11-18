// One saved document: the original beside the details Claude found.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Header, type DetailItem } from "../../detail";
import { KeyDetails, type TodoState } from "../../key-details";
import { ShareButton } from "../../share-button";
import { DeleteButton } from "./delete-button";
import { PreviewToggle } from "./preview-toggle";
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
  // Done / snoozed state of this document's to-dos, shared with the Reminders tab.
  const { data: statusRows } = await supabase
    .from("deadline_status")
    .select("detail_key, status, snoozed_until")
    .eq("document_id", doc.id);
  const todo: TodoState = new Map(
    (statusRows ?? [])
      .filter((r) => r.status === "done" || r.status === "snoozed")
      .map((r) => [Number(r.detail_key), { status: r.status as "done" | "snoozed", snoozedUntil: r.snoozed_until as string | null }]),
  );
  const isImage = doc.mime_type.startsWith("image/");
  // Name first; the date in brackets only for school and tax papers, like Folders (Helan, 2026-11-17).
  const name = splitName(doc.display_name || doc.title, details as { label?: string; value?: string }[]);
  const shownName = name.date && alwaysDated(folder) ? `${name.name} (${name.date})` : name.name;

  return (
    <main className="wrap doc-page wide">
      <Header email={auth.user.email} />
      <Link href="/" className="link">← All documents</Link>

      {/* On a wide screen the original sits beside the details (Helan, 2026-11-18). */}
      <div className="doc-layout">
      <section className="results">
        <div className="box">
          {/* The type label and folder path were removed to keep the top clean (Helan, 2026-11-17). */}
          {/* A small "Original ↗" link sits beside the name instead of its own line (Helan, 2026-11-18). */}
          <div className="doc-title">
            <h2>{shownName}</h2>
            {signed?.signedUrl && (
              <span className="doc-title-links">
                <a className="link doc-original" href={signed.signedUrl} target="_blank" rel="noreferrer">Original ↗</a>
                <PreviewToggle show />
              </span>
            )}
          </div>
          {/* One full sentence on what the file is (update-19); older documents fall back to the summary. */}
          <p className="doc-about">{doc.about || doc.summary}</p>
          {/* Share stands out near the top, apart from Download and Delete (Helan, 2026-11-18). */}
          <div className="doc-share">
            <ShareButton
              target={{
                kind: "document",
                documentId: doc.id,
                name: shownName,
                details: details.map((d) => ({ label: d.label, value: d.value })),
              }}
            />
          </div>
          {signed?.signedUrl && isImage && (
            // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
            <img src={signed.signedUrl} alt="Your uploaded document" className="preview doc-preview-inline" />
          )}
        </div>

        <KeyDetails details={details} docId={doc.id} todo={todo} />

        {/* One quiet row: Download · Delete. Share moved up to stand on its own (Helan, 2026-11-18). */}
        <div className="doc-actions">
          {download?.signedUrl && (
            <a className="link" href={download.signedUrl} title={`Downloads as ${fileName}`}>Download</a>
          )}
          <DeleteButton id={doc.id} />
        </div>
      </section>

      {signed?.signedUrl && (
        <aside className="doc-side" aria-label="Original document">
          {/* Full size in a new tab; "Original ↗" by the name hides while this panel shows (Helan, 2026-11-18). */}
          <div className="doc-side-bar">
            <a href={signed.signedUrl} target="_blank" rel="noreferrer">Open ↗</a>
            <PreviewToggle />
          </div>
          {/* Fills the right side of the screen, with a line between it and the details; the
              whole file scrolls inside it (Helan, 2026-11-18). */}
          {isImage ? (
            <div className="doc-side-scroll">
              {/* eslint-disable-next-line @next/next/no-img-element -- the user's own private file */}
              <img src={signed.signedUrl} alt="Your uploaded document" />
            </div>
          ) : (
            <iframe src={`${signed.signedUrl}#toolbar=0&navpanes=0&view=FitH`} title="Original PDF" />
          )}
        </aside>
      )}
      </div>
    </main>
  );
}
