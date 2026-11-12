"use client";

// Opened from the "reset your password" email. You arrive already signed in
// (the email link signs you in once), then choose a new password here.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PixelD } from "../detail";

export default function ResetPassword() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setBusy(false);
    } else router.replace("/");
  }

  return (
    <div className="auth">
      <div className="auth-logo">
        <PixelD />
        <span className="wordmark">docketr</span>
      </div>
      <form className="auth-card" onSubmit={submit} style={{ marginTop: 28 }}>
        <h1>New password</h1>
        <label className="uline">
          <input
            type={show ? "text" : "password"}
            required
            minLength={8}
            placeholder="New password (8+ letters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <button type="button" className="link" onClick={() => setShow(!show)}>
            {show ? "Hide" : "Show"}
          </button>
        </label>
        {error && <p className="auth-msg err">{error}</p>}
        <button type="submit" className="auth-submit" disabled={busy}>
          {busy ? "One moment…" : "Save new password"}
        </button>
      </form>
    </div>
  );
}
