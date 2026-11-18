"use client";

// "Share" for one answer or one document: pick how long the link lasts, create it, copy it.
// Nothing is shared until you click "Create link".
import { useState } from "react";
import Link from "next/link";

type Target =
  | { kind: "answer"; question: string; parts: unknown[] }
  // `details`: the document's details in order, so you can pick a few to share (Helan, 2026-11-18).
  | { kind: "document"; documentId: string; name: string; details?: { label: string; value: string }[] };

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
  // "all" = the whole document; "pick" = only the ticked details (no summary, no original file).
  const [mode, setMode] = useState<"all" | "pick">("all");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const canPick = target.kind === "document" && (target.details?.length ?? 0) > 0;
  const toggle = (i: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  async function create() {
    setBusy(true);
    setError("");
    try {
      const body =
        target.kind === "answer"
          ? { kind: "answer", question: target.question, parts: target.parts, days }
          : {
              kind: "document",
              document_id: target.documentId,
              days,
              ...(mode === "pick" ? { detail_indexes: [...picked] } : {}),
            };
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

  const what =
    target.kind === "answer"
      ? "this answer, its sources and the original files they come from"
      : mode === "pick"
        ? `only the ${picked.size === 1 ? "detail" : `${picked.size} details`} you tick below from “${target.name}”. Not the rest of the document or the original file`
        : `“${target.name}”: its summary, key details and the original file`;

  return (
    <div className="share-panel">
      {!link ? (
        <>
          <span className="box-label">SHARE A PRIVATE LINK</span>
          {canPick && (
            <div className="share-days" role="radiogroup" aria-label="What to share">
              <span className="muted">Share</span>
              <button type="button" role="radio" aria-checked={mode === "all"} className={mode === "all" ? "on" : ""} onClick={() => setMode("all")}>
                Whole document
              </button>
              <button type="button" role="radio" aria-checked={mode === "pick"} className={mode === "pick" ? "on" : ""} onClick={() => setMode("pick")}>
                Pick details
              </button>
            </div>
          )}
          <p className="share-what">The link shows {what}. Nothing else in your account.</p>
          {canPick && mode === "pick" && target.kind === "document" && (
            <ul className="share-pick">
              {target.details!.map((d, i) => (
                <li key={i}>
                  <label>
                    <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} />
                    <span className="share-pick-label">{d.label}</span>
                    <span className="share-pick-value">{d.value}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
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
            <button type="button" className="btn" onClick={create} disabled={busy || (mode === "pick" && picked.size === 0)}>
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
