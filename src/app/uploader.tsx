"use client";

// Upload box. Sends the file to /api/extract, then opens the saved document.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { prepareFile } from "@/lib/image";

export function Uploader() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setError("");
    setBusy(true);
    try {
      // iPhone HEIC -> JPEG, and big photos shrunk, before anything is uploaded.
      const ready = await prepareFile(file);
      const body = new FormData();
      body.append("file", ready);
      const res = await fetch("/api/extract", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      router.push(`/documents/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <>
      <label className={`drop ${busy ? "busy" : ""}`}>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif,application/pdf"
          disabled={busy}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <span className="drop-label">UPLOAD</span>
        <span className="drop-main">{busy ? `Reading ${fileName}…` : "Choose a photo or PDF"}</span>
        <span className="drop-hint">iPhone photos, JPG, PNG or PDF · up to 20 MB · saved privately to your account</span>
      </label>
      {busy && (
        <p className="reading">
          <span className="blink" /> Claude is reading the document. This takes about 10–40 seconds.
        </p>
      )}
      {error && <div className="box error">{error}</div>}
    </>
  );
}
