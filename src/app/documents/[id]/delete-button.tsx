"use client";

// "Delete anytime" promise: removes the details and the original file.
import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!confirm("Delete this document and its original file? This can't be undone.")) return;
    setBusy(true);
    const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
    if (res.ok) router.replace("/");
    else {
      setBusy(false);
      alert("Couldn't delete. Try again.");
    }
  }

  return (
    <button type="button" className="danger" onClick={remove} disabled={busy}>
      {busy ? "Deleting…" : "Delete this document"}
    </button>
  );
}
