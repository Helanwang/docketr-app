"use client";

// Shown when some documents have no folder yet. Files and renames them in one go.
import { useState } from "react";
import { useRouter } from "next/navigation";

export function OrganizeButton({ count }: { count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/organize", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
  }

  return (
    <div className="box organize">
      <span>
        {count} document{count > 1 ? "s aren't" : " isn't"} filed yet. Docketr can name and sort {count > 1 ? "them" : "it"} for you.
      </span>
      <button type="button" onClick={run} disabled={busy}>
        {busy ? "Organizing…" : "Organize now"}
      </button>
      {error && <span className="err">{error}</span>}
    </div>
  );
}
