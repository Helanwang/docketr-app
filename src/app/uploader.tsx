"use client";

// Upload box. Pick or drop one or more files; each goes to /api/extract in turn.
// One file: opens the saved document when done (same as before).
// Several files: stays here and shows a status line per file, so you can watch them finish.
// Up to PARALLEL files are read at the same time: fast, but not so many that Claude's
// rate limit kicks in.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { prepareFile } from "@/lib/image";

const MAX_FILES = 10;
const BATCH_FROM = 7; // this many files or more go to half-price batch reading (Helan, 2026-11-15)
const PARALLEL = 3;

type Item = {
  name: string;
  status: "waiting" | "reading" | "done" | "failed";
  id?: string;
  error?: string;
};

async function uploadOne(file: File): Promise<string> {
  // iPhone HEIC -> JPEG, and big photos shrunk, before anything is uploaded.
  const ready = await prepareFile(file);
  const body = new FormData();
  body.append("file", ready);
  const res = await fetch("/api/extract", { method: "POST", body });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data.id as string;
}

export function Uploader() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState(false);

  function update(i: number, patch: Partial<Item>) {
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  }

  async function handleFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0 || busy) return;
    setError("");
    if (files.length > MAX_FILES) {
      setError(`You can upload up to ${MAX_FILES} files at a time. You picked ${files.length}.`);
      return;
    }
    setBusy(true);
    setNotice("");
    setItems(files.map((f) => ({ name: f.name, status: "waiting" })));

    // Single file: keep the old flow and open it straight away.
    if (files.length === 1) {
      update(0, { status: "reading" });
      try {
        const id = await uploadOne(files[0]);
        router.push(`/documents/${id}`);
      } catch (e) {
        setItems([]);
        setError(e instanceof Error ? e.message : "Something went wrong.");
        setBusy(false);
      }
      return;
    }

    // A big stack (more than 6 files): send them to half-price batch reading. The originals are
    // saved right away and the documents appear on this page as they finish (usually within
    // minutes, guaranteed within 24 hours). Up to 6 files are read instantly below, because
    // people uploading a few papers want to see them right away.
    // If batch reading isn't set up yet, big stacks are read instantly too.
    if (files.length >= BATCH_FROM) try {
      setItems(files.map((f) => ({ name: f.name, status: "reading" })));
      const body = new FormData();
      for (const f of files) body.append("file", await prepareFile(f));
      const res = await fetch("/api/extract-batch", { method: "POST", body });
      const data = await res.json();
      if (res.ok) {
        setItems([]);
        setNotice(
          `Sent ${data.waiting} documents to be filed at half price. They'll appear below as they finish, usually within a few minutes. You can leave this page.`,
        );
        setBusy(false);
        router.refresh();
        return;
      }
      if (!/aren't set up/.test(data.error ?? "")) throw new Error(data.error ?? "Something went wrong.");
    } catch (e) {
      setItems([]);
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
      return;
    }

    // A few "workers" each take the next file in the queue, so up to PARALLEL read at once.
    let next = 0;
    async function worker() {
      while (next < files.length) {
        const i = next++;
        update(i, { status: "reading" });
        try {
          const id = await uploadOne(files[i]);
          update(i, { status: "done", id });
          router.refresh(); // show it in "Your documents" below right away
        } catch (e) {
          update(i, { status: "failed", error: e instanceof Error ? e.message : "Something went wrong." });
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, worker));
    setBusy(false);
  }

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
          handleFiles(e.dataTransfer.files);
        }}
      >
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif,application/pdf"
          disabled={busy}
          onChange={(e) => {
            handleFiles(e.target.files);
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
          This takes about 10–40 seconds{total > 1 ? " per batch" : ""}.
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
