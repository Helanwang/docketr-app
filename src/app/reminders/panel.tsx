"use client";

// On/off switch for reminder emails, and a link that sends a test email now.
import { useState } from "react";

export function RemindersPanel({
  enabled: initial,
  resendReady,
  disabled,
}: {
  enabled: boolean;
  resendReady: boolean;
  disabled: boolean;
}) {
  const [enabled, setEnabled] = useState(initial);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<"toggle" | "test" | null>(null);

  async function toggle() {
    setBusy("toggle");
    setErr("");
    setMsg("");
    const next = !enabled;
    const res = await fetch("/api/reminders/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    });
    const data = await res.json();
    if (res.ok) setEnabled(next);
    else setErr(data.error ?? "Something went wrong.");
    setBusy(null);
  }

  async function sendTest() {
    setBusy("test");
    setErr("");
    setMsg("");
    const res = await fetch("/api/reminders/test", { method: "POST" });
    const data = await res.json();
    if (res.ok)
      setMsg(
        `Sent to ${data.to}. Check your inbox (and spam).${data.sample ? " It uses an example deadline, since none of yours are coming up." : ""}`,
      );
    else setErr(data.error ?? "Something went wrong.");
    setBusy(null);
  }

  // One quiet line instead of a heavy settings box: status on the left, two text links on the right.
  return (
    <div className="rem-bar">
      <div className="rem-bar-row">
        <span className="rem-status">
          <i className={`rem-dot${enabled ? " on" : ""}`} aria-hidden />
          Email reminders are <b>{enabled ? "on" : "off"}</b>
        </span>
        <span className="rem-links">
          <button type="button" className="link" onClick={toggle} disabled={disabled || busy !== null}>
            {enabled ? "Turn off" : "Turn on"}
          </button>
          <span aria-hidden>·</span>
          <button type="button" className="link" onClick={sendTest} disabled={!resendReady || busy !== null}>
            {busy === "test" ? "Sending…" : "Send a test email"}
          </button>
        </span>
      </div>
      {!resendReady && <p className="muted">Email sending isn&apos;t connected yet (Resend). See README.md.</p>}
      {msg && <p className="auth-msg">{msg}</p>}
      {err && <p className="auth-msg err">{err}</p>}
    </div>
  );
}
