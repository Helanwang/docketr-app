"use client";

// The Feedback form: one box, one button.
import { useState } from "react";

export function FeedbackForm() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  async function send() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setSent(true);
      setText("");
    } else setErr(data.error ?? "Something went wrong.");
    setBusy(false);
  }

  if (sent) {
    return (
      <div className="fb">
        <p>Thanks, that went straight to the person who runs Docketr.</p>
        <button type="button" className="link" onClick={() => setSent(false)}>Send another</button>
      </div>
    );
  }
  return (
    <div className="fb">
      <textarea
        value={text}
        maxLength={2000}
        rows={7}
        placeholder="What's confusing, missing or broken? What would you like Docketr to do?"
        onChange={(e) => setText(e.target.value)}
        aria-label="Your feedback"
      />
      <div className="fb-row">
        <span className="muted">{text.length} / 2000</span>
        <button type="button" className="fb-send" disabled={busy || !text.trim()} onClick={send}>
          {busy ? "Sending…" : "Send feedback"}
        </button>
      </div>
      {err && <p className="auth-msg err">{err}</p>}
    </div>
  );
}
