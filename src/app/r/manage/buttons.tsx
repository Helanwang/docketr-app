"use client";

// Mark done / snooze buttons for the email link page. Nothing happens until a button is pressed,
// so email scanners that open links can't change anything.
import { useState } from "react";

type Action = "done" | "snooze1" | "snooze7" | "reopen";
const DONE_TEXT: Record<Action, string> = {
  done: "Marked done. You won't get more reminders about this one.",
  snooze1: "Snoozed until tomorrow. You'll get a reminder then.",
  snooze7: "Snoozed for a week. You'll get a reminder then, if it's still coming up.",
  reopen: "Reopened. Reminders are back on for this one.",
};

export function ManageButtons({ d, k, s, status, snoozedUntil }: { d: string; k: string; s: string; status: string; snoozedUntil: string | null }) {
  const [result, setResult] = useState<Action | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(action: Action) {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/reminders/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ d, k, s, action }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setResult(action);
    else setErr(data.error ?? "Something went wrong.");
    setBusy(false);
  }

  if (result) return <p className="auth-msg">{DONE_TEXT[result]}</p>;
  return (
    <div className="rem-actions">
      {status === "done" && <p className="muted">Already marked done.</p>}
      {status === "snoozed" && <p className="muted">Snoozed until {snoozedUntil}.</p>}
      {status === "open" ? (
        <>
          <button type="button" className="primary" disabled={busy} onClick={() => go("done")}>Mark done</button>
          <button type="button" disabled={busy} onClick={() => go("snooze1")}>Snooze 1 day</button>
          <button type="button" disabled={busy} onClick={() => go("snooze7")}>Snooze 1 week</button>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => go("reopen")}>Reopen</button>
      )}
      {err && <p className="auth-msg err">{err}</p>}
    </div>
  );
}
