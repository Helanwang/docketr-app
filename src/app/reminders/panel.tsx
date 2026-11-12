"use client";

// On/off switch for reminder emails, and a button that sends a test email now.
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

  return (
    <div className="box rem-panel">
      <span className="box-label">SETTINGS</span>
      <div className="rem-row">
        <span>
          Email reminders: <b>{enabled ? "On" : "Off"}</b>
        </span>
        <button type="button" onClick={toggle} disabled={disabled || busy !== null}>
          {enabled ? "Turn off" : "Turn on"}
        </button>
      </div>
      <div className="rem-row">
        <span>
          {resendReady ? "Send yourself a sample reminder to check it works." : "Email sending isn't connected yet (Resend). See README.md."}
        </span>
        <button type="button" onClick={sendTest} disabled={!resendReady || busy !== null}>
          {busy === "test" ? "Sending…" : "Send test email"}
        </button>
      </div>
      {msg && <p className="auth-msg">{msg}</p>}
      {err && <p className="auth-msg err">{err}</p>}
    </div>
  );
}
