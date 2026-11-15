"use client";

// Change password, right in Settings. (Signed in with Google? You don't need one, but you can add one.)
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true);
    setErr("");
    setMsg("");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) setErr(error.message);
    else {
      setMsg("Password changed.");
      setPassword("");
      setOpen(false);
    }
    setBusy(false);
  }

  return (
    <div className="set-inline">
      {!open ? (
        <>
          <button type="button" className="link" onClick={() => { setMsg(""); setOpen(true); }}>Change password</button>
          {msg && <span className="auth-msg">{msg}</span>}
        </>
      ) : (
        <span className="set-pw">
          <input
            type={show ? "text" : "password"}
            minLength={8}
            autoFocus
            placeholder="New password (8+ letters)"
            value={password}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && password.length >= 8 && save()}
          />
          <button type="button" className="link" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          <button type="button" className="link" disabled={busy || password.length < 8} onClick={save}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="link" onClick={() => { setOpen(false); setPassword(""); setErr(""); }}>Cancel</button>
        </span>
      )}
      {err && <span className="auth-msg err">{err}</span>}
    </div>
  );
}
