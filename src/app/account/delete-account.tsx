"use client";

// Delete my account: always visible, plain styling. Type DELETE, then everything is removed for good.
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
    <div className="set-del">
      <div className="set-del-body">
        <p className="muted">
          This permanently deletes your account, every document and original file, your question history and your
          settings. It cannot be undone. Download your data first if you want a copy.
        </p>
        <span className="set-pw">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type DELETE to confirm" autoComplete="off" aria-label="Type DELETE to confirm" />
          <button type="button" className="link set-del-go" onClick={remove} disabled={busy || text !== "DELETE"}>
            {busy ? "Deleting…" : "Delete my account"}
          </button>
        </span>
        {error && <p className="auth-msg err">{error}</p>}
      </div>
    </div>
  );
}
