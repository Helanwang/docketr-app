"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteQuestion({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    const res = await fetch(`/api/history/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
    else setBusy(false);
  }
  return (
    <button type="button" className="link" onClick={remove} disabled={busy}>
      {busy ? "Deleting…" : "Delete"}
    </button>
  );
}
