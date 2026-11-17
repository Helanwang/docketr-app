"use client";

// One deadline on the Reminders tab, with Done / Snooze / Reopen buttons.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Quote } from "../quote";

export type CardItem = {
  kind: "deadline" | "date";
  docId: string;
  index: number;
  docName: string;
  label: string;
  value: string;
  amount: string | null;
  quote: string;
  when: string; // "tomorrow", "3 days ago"
  dateText: string; // "Wed, Nov 18, 2026"
  daysLeft: number;
  status: "open" | "done" | "snoozed";
  snoozedUntil: string | null;
};

type Action = "done" | "snooze1" | "snooze7" | "reopen";

export function DeadlineCard({ item, canEdit }: { item: CardItem; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);

  async function act(action: Action) {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/reminders/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docId: item.docId, key: String(item.index), action }),
    });
    if (res.ok) router.refresh();
    else setErr((await res.json().catch(() => ({}))).error ?? "Something went wrong.");
    setBusy(false);
  }

  const overdue = item.status === "open" && item.daysLeft < 0;
  const due =
    item.status === "done"
      ? "Done"
      : item.status === "snoozed"
        ? `Snoozed to ${item.snoozedUntil}`
        : item.daysLeft < 0
          ? "Past due" // the Past due list: just the label and the date, like Done (Helan, 2026-11-17)
          : item.when;

  // Same look as History: one box per item, blue bullet, title and a quiet line under it,
  // the right side holds the timing, and clicking opens the quote and the buttons.
  return (
    <div className={`box histlist-item rem-item${open ? " open" : ""}${item.status === "done" ? " passed" : ""}`}>
      <button type="button" className="histlist-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="histlist-main">
          <strong>
            {item.label}
            {item.amount ? ` · ${item.amount}` : ""}
          </strong>
          <span className="histlist-preview">{item.kind === "date" ? `Key date · ${item.docName}` : item.docName}</span>
        </span>
        <span className="histlist-meta">
          <span className={`rem-due${overdue ? " late" : ""}${item.status !== "open" ? " off" : ""}`}>{due}</span>
          <span>{item.dateText}</span>
          <span className="histlist-toggle">{open ? "Close ▴" : "▾"}</span>
        </span>
      </button>
      {open && (
        <div className="histlist-body">
          <span className="source">
            <Quote text={item.quote} />
          </span>
          <Link href={`/documents/${item.docId}`} className="link">Open document</Link>
          {canEdit && (
            <div className="rem-actions">
              {item.status === "open" ? (
                <>
                  <button type="button" className="primary" disabled={busy} onClick={() => act("done")}>Mark done</button>
                  <button type="button" disabled={busy} onClick={() => act("snooze1")}>Snooze 1 day</button>
                  <button type="button" disabled={busy} onClick={() => act("snooze7")}>Snooze 1 week</button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => act("reopen")}>Reopen</button>
              )}
            </div>
          )}
          {err && <p className="auth-msg err">{err}</p>}
        </div>
      )}
    </div>
  );
}
