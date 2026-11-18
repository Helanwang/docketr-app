"use client";

// Upload box on the Documents page. Pick or drop one or more files; the upload manager
// (upload-manager.tsx) does the work, so uploads keep going if you switch tabs.
// One file: opens the saved document when done (if you're still here).
// 2–6 files: read now, 3 at a time, with a status line per file.
// 7+ files: half-price batch reading in the background.
import { useEffect, useState } from "react";
import Link from "next/link";
import { MAX_FILES, PARALLEL, useUploads } from "./upload-manager";

// The full upload box, shown to people with no documents yet. Accounts that already have
// documents get the slim full-width bar instead (UploadBar) and this progress part.
export function Uploader() {
  return (
    <>
      <DropBox />
      <UploadProgress />
    </>
  );
}

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif,application/pdf";

// Slim full-width upload bar: same width as the big box, much shorter (Helan, 2026-11-17).
// Files can be dropped on it or anywhere on the page.
export function UploadBar() {
  const { busy, items, start } = useUploads();
  const [dragging, setDragging] = useState(false);
  const total = items.length;
  const finished = items.filter((it) => it.status === "done" || it.status === "failed").length;

  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return; // dragging a document onto a folder is not an upload
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      if (!busy) start(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [busy, start]);

  return (
    <>
      <label className={`upload-bar${busy ? " busy" : ""}${dragging ? " dragging" : ""}`}>
        <input
          type="file"
          multiple
          accept={ACCEPT}
          disabled={busy}
          onChange={(e) => {
            start(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <strong>{busy ? (total > 1 ? `Reading ${total} files · ${finished} done…` : "Reading…") : dragging ? "Drop to upload" : "+ Upload"}</strong>
        {!busy && !dragging && <span className="upload-bar-hint">Choose or drop photos and PDFs · up to {MAX_FILES} at once</span>}
      </label>
      {dragging && <div className="drop-veil" aria-hidden>Drop photos or PDFs to upload</div>}
    </>
  );
}

function DropBox() {
  const { busy, items, start } = useUploads();
  const [dragging, setDragging] = useState(false);

  const total = items.length;
  const finished = items.filter((it) => it.status === "done" || it.status === "failed").length;
  const current = items.find((it) => it.status === "reading");

  return (
    <>
      <label
        className={`drop ${busy ? "busy" : ""} ${dragging ? "dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          start(Array.from(e.dataTransfer.files));
        }}
      >
        <input
          type="file"
          multiple
          accept={ACCEPT}
          disabled={busy}
          onChange={(e) => {
            start(Array.from(e.target.files ?? []));
            e.target.value = ""; // so picking the same files again still works
          }}
        />
        <span className="drop-label">UPLOAD</span>
        <span className="drop-main">
          {busy
            ? total > 1
              ? `Reading ${total} files · ${finished} done…`
              : `Reading ${current?.name ?? ""}…`
            : "Choose or drop photos and PDFs"}
        </span>
        <span className="drop-hint">
          Up to {MAX_FILES} at once · iPhone photos, JPG, PNG or PDF · up to 20 MB each · saved privately to your account
        </span>
      </label>
    </>
  );
}

// Reading progress, the per-file list, and notices. Shown under either upload control.
export function UploadProgress() {
  const { busy, items, notice, error } = useUploads();
  const total = items.length;
  const finished = items.filter((it) => it.status === "done" || it.status === "failed").length;

  return (
    <>
      {busy && (
        <p className="reading">
          <span className="blink" /> Claude is reading {total > 1 ? `your documents, ${PARALLEL} at a time` : "the document"}.
          This takes about 10–40 seconds{total > 1 ? " per batch" : ""}. You can switch tabs; it keeps going.
        </p>
      )}

      {total > 1 && (
        <div className="box upload-list">
          <span className="box-label">
            {busy ? "UPLOADING" : "UPLOADED"} · {finished} OF {total}
          </span>
          {items.map((it, i) => (
            <div key={i} className={`upload-item ${it.status}`}>
              <span className="upload-status">
                {it.status === "waiting" && "WAITING"}
                {it.status === "reading" && "READING"}
                {it.status === "done" && "DONE"}
                {it.status === "failed" && "FAILED"}
              </span>
              <span className="upload-name">
                {it.status === "done" && it.id ? <Link href={`/documents/${it.id}`}>{it.name}</Link> : it.name}
                {it.error && <span className="upload-error"> · {it.error}</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {notice && <div className="box batch-notice">{notice}</div>}
      {error && <div className="box error">{error}</div>}
    </>
  );
}
