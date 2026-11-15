"use client";

// "Share" for one answer or one document: pick how long the link lasts, create it, copy it.
// Nothing is shared until you click "Create link".
import { useState } from "react";
import Link from "next/link";

type Target =
  | { kind: "answer"; question: string; parts: unknown[] }
  | { kind: "document"; documentId: string; name: string };

const CHOICES = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
];

export function ShareButton({ target }: { target: Target }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ url: string; until: string } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const body =
        target.kind === "answer"
          ? { kind: "answer", question: target.question, parts: target.parts, days }
          : { kind: "document", document_id: target.documentId, days };
      const res = await fetch("/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't create the link.");
      setLink({ url: data.url, until: new Date(data.expires_at).toLocaleDateString("en-US", { month: "long", day: "numeric" }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create the link.");
    }
    setBusy(false);
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the link is selectable in the box if copying isn't allowed */
    }
  }

  if (!open) {
    return (
      <button type="button" className="share-open" onClick={() => setOpen(true)}>
        Share ↗
      </button>
    );
  }

  const what = target.kind === "answer" ? "this answer, its sources and the original files they come from" : `“${target.name}”: its summary, key details and the original file`;

  return (
    <div className="share-panel">
      {!link ? (
        <>
          <span className="box-label">SHARE A PRIVATE LINK</span>
          <p className="share-what">The link shows {what}. Nothing else in your account.</p>
          <div className="share-days" role="radiogroup" aria-label="Link lasts">
            <span className="muted">Link lasts</span>
            {CHOICES.map((c) => (
              <button
                key={c.days}
                type="button"
                role="radio"
                aria-checked={days === c.days}
                className={days === c.days ? "on" : ""}
                onClick={() => setDays(c.days)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="share-actions">
            <button type="button" className="btn" onClick={create} disabled={busy}>
              {busy ? "Creating…" : "Create link"}
            </button>
            <button type="button" className="link" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="box-label">LINK READY</span>
          <div className="share-link-row">
            <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
            <button type="button" className="btn" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="muted share-hint">
            Anyone with this link can see it until {link.until}. Turn it off anytime in <Link href="/settings#shared" className="link">Settings</Link>.
          </p>
        </>
      )}
      {error && <p className="share-error">{error}</p>}
    </div>
  );
}
