"use client";

// Danger zone: type DELETE, then everything is removed for good.
import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteAccount() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: text }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      router.replace("/login");
      router.refresh();
    } else {
      setError(data.error ?? "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="box danger-zone">
      <span className="box-label">DELETE MY ACCOUNT</span>
      <p>
        This permanently deletes your account, every document and original file, your question history and
        your settings. It cannot be undone.
      </p>
      <label className="dz-field">
        <span className="small">Type DELETE to confirm</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="DELETE" autoComplete="off" />
      </label>
      <button type="button" className="danger" onClick={remove} disabled={busy || text !== "DELETE"}>
        {busy ? "Deleting…" : "Delete everything"}
      </button>
      {error && <p className="auth-msg err">{error}</p>}
    </div>
  );
}
