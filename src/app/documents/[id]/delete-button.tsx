"use client";

// "Delete anytime" promise: removes the details and the original file.
// Confirms on the page itself (not a browser pop-up, which some browsers block silently).
import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteButton({ id }: { id: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.replace("/");
      router.refresh();
      return;
    }
    const data = await res.json().catch(() => ({}));
    setError(data.error ?? "Couldn't delete. Try again.");
    setBusy(false);
  }

  if (!asking) {
    return (
      <button type="button" className="danger" onClick={() => setAsking(true)}>
        Delete this document
      </button>
    );
  }

  return (
    <div className="delete-confirm">
      <span>Delete this document and its original file? This can&apos;t be undone.</span>
      <div className="delete-confirm-actions">
        <button type="button" className="danger" onClick={remove} disabled={busy}>
          {busy ? "Deleting…" : "Yes, delete permanently"}
        </button>
        <button type="button" className="link" onClick={() => setAsking(false)} disabled={busy}>
          Cancel
        </button>
      </div>
      {error && <span className="share-error">{error}</span>}
    </div>
  );
}
