"use client";

// Sign in or create an account. One centered card, in the style of Wispr Flow's
// "Get started" page: serif heading, outlined buttons, underline-only fields.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PixelD } from "../detail";

// "Continue with Google" only shows once Google sign-in is set up in Supabase
// (then add NEXT_PUBLIC_GOOGLE_LOGIN=1 to .env.local).
const GOOGLE_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_LOGIN === "1";

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up" | "reset">("up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // Sign up goes one step at a time: first the email, then the password.
  const [step, setStep] = useState<"email" | "password">("email");
  const [sent, setSent] = useState(false); // the confirmation email has been sent

  // Coming back from a confirmation link that couldn't sign this browser in: the email is confirmed,
  // so ask for a normal sign-in instead of looking like nothing happened.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("confirmed") === "1") {
      setMode("in");
      setNote("Your email is confirmed. Sign in to continue.");
    } else if (q.get("expired") === "1") {
      // A confirmation link works once. If it was already used, the account is probably confirmed.
      setMode("in");
      setNote("That link has expired or was already used. Try signing in. If that doesn't work, reset your password.");
    }
  }, []);

  async function google() {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "up" && step === "email") {
      setError("");
      setStep("password");
      return;
    }
    setBusy(true);
    setError("");
    setNote("");
    const supabase = createClient();
    if (mode === "reset") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${location.origin}/auth/callback?next=/reset-password`,
      });
      if (error) setError(error.message);
      else setNote("If that email has an account, we've sent a link to reset your password. Check your inbox.");
    } else if (mode === "up") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${location.origin}/auth/callback` },
      });
      if (error) setError(error.message);
      else if (!data.session) setSent(true);
      else router.replace("/");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else router.replace("/");
    }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="auth-logo">
        <PixelD />
        <span className="wordmark">docketr</span>
      </div>

      {sent ? (
        <div className="auth-card">
          <h1>Check your email</h1>
          <p className="auth-msg">
            We sent a confirmation link to <b>{email}</b>. Open it in this browser and you&apos;ll be signed in. It can take a few minutes, so look in spam too.
          </p>
          <button type="button" className="auth-switch" onClick={() => { setSent(false); setStep("email"); setPassword(""); }}>
            Use a different email
          </button>
        </div>
      ) : (
      <form className="auth-card" onSubmit={submit}>
        <h1>{mode === "up" ? (step === "email" ? "Sign up" : "Create a password") : mode === "in" ? "Sign in" : "Reset password"}</h1>

        {GOOGLE_ENABLED && mode !== "reset" && !(mode === "up" && step === "password") && (
          <>
            <button type="button" className="auth-social" onClick={google}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.1 5.3-4.5 7l7.3 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
                <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.7 2.2-8.6 2.2-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
              </svg>
              Continue with Google
            </button>
            <div className="auth-or"><span>or</span></div>
          </>
        )}

        {mode === "up" && step === "password" ? (
          <p className="auth-step">
            {email}{" "}
            <button type="button" className="link" onClick={() => { setStep("email"); setError(""); }}>Change</button>
          </p>
        ) : (
          <label className="uline">
            <input
              type="email"
              required
              autoFocus={mode === "up"}
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
        )}

        {mode !== "reset" && !(mode === "up" && step === "email") && (
          <label className="uline">
            <input
              type={show ? "text" : "password"}
              required
              minLength={8}
              autoFocus={mode === "up"}
              placeholder={mode === "up" ? "Create a password" : "Password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
            />
            <button type="button" className="link" onClick={() => setShow(!show)}>
              {show ? "Hide" : "Show"}
            </button>
          </label>
        )}
        {mode === "up" && step === "password" && <p className="auth-hint">Use 8 or more characters.</p>}
        {mode === "in" && (
          <button type="button" className="auth-switch" style={{ alignSelf: "flex-start", fontSize: 13 }} onClick={() => { setMode("reset"); setError(""); setNote(""); }}>
            Forgot password?
          </button>
        )}

        {error && <p className="auth-msg err">{error}</p>}
        {note && <p className="auth-msg">{note}</p>}

        <button type="submit" className="auth-submit" disabled={busy}>
          {busy ? "One moment…" : mode === "up" ? (step === "email" ? "Continue" : "Create account") : mode === "in" ? "Sign in" : "Send reset link"}
        </button>

        <button
          type="button"
          className="auth-switch"
          onClick={() => {
            setMode(mode === "up" ? "in" : "up");
            setStep("email");
            setError("");
            setNote("");
          }}
        >
          {mode === "up" ? "Already have an account? Sign in" : mode === "in" ? "New to Docketr? Sign up" : "Back to sign in"}
        </button>
      </form>
      )}

      <p className="auth-fine">Only you see your documents. Never sold. Never used to train AI.{" "}<Link href="/privacy" className="link">Privacy</Link> · <Link href="/terms" className="link">Terms</Link></p>
    </div>
  );
}
