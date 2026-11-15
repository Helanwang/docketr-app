"use client";

// Upload box on the Documents page. Pick or drop one or more files; the upload manager
// (upload-manager.tsx) does the work, so uploads keep going if you switch tabs.
// One file: opens the saved document when done (if you're still here).
// 2–6 files: read now, 3 at a time, with a status line per file.
// 7+ files: half-price batch reading in the background.
import { useState } from "react";
import Link from "next/link";
import { MAX_FILES, PARALLEL, useUploads } from "./upload-manager";

export function Uploader() {
  const { busy, items, notice, error, start } = useUploads();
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
          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif,application/pdf"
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
