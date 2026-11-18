"use client";

// The checkbox and "Snooze 1 week" on a document page's To do rows (Helan, 2026-11-18).
// They save through the same /api/reminders/status as the Reminders tab, so both stay in sync.
import { useRouter } from "next/navigation";
import { useState } from "react";

type Action = "done" | "snooze7" | "reopen";

function useAct(docId: string, index: number) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function act(action: Action) {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/reminders/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docId, key: String(index), action }),
    });
    if (res.ok) router.refresh();
    else setErr((await res.json().catch(() => ({}))).error ?? "Couldn't save.");
    setBusy(false);
  }
  return { act, busy, err };
}

export function TodoCheck({ docId, index, done, label }: { docId: string; index: number; done: boolean; label: string }) {
  const { act, busy, err } = useAct(docId, index);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark "${label}" not done` : `Mark "${label}" done`}
      title={err || (done ? "Mark not done" : "Mark done")}
      className={`todo-check${done ? " on" : ""}${err ? " err" : ""}`}
      disabled={busy}
      onClick={(e) => {
        // The row itself opens the source line; the box only ticks.
        e.preventDefault();
        e.stopPropagation();
        act(done ? "reopen" : "done");
      }}
    >
      {done ? "✓" : ""}
    </button>
  );
}

export function TodoSnooze({ docId, index, snoozed }: { docId: string; index: number; snoozed: boolean }) {
  const { act, busy, err } = useAct(docId, index);
  return (
    <span className="todo-snooze">
      <button type="button" className="link" disabled={busy} onClick={() => act(snoozed ? "reopen" : "snooze7")}>
        {snoozed ? "Unsnooze" : "Snooze 1 week"}
      </button>
      {err && <span className="share-error"> {err}</span>}
    </span>
  );
}
