"use client";

// Sign in or create an account. One centered card, in the style of Wispr Flow's
// "Get started" page: serif heading, outlined buttons, underline-only fields.
import { useEffect, useRef, useState } from "react";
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

  // Waiting for the email to be confirmed (often on a phone): try signing in with the email and password
  // just typed, every 12 seconds, when this tab comes back into view, and right away when the confirm
  // page in this browser says so. Once confirmed, sign-in works and the app opens (Helan, 2026-11-19).
  // 12 seconds keeps under Supabase's limit of 30 sign-ins per 5 minutes. Stops after 30 minutes.
  // The Mac pauses timers in windows that aren't in front (seen 2026-11-19: no tries while Helan was on
  // her phone), so it also tries the moment the window is clicked or shown again, and the
  // "I've confirmed" button tries on demand. Opens the app with a full page load, because a soft
  // router jump could reuse the old "signed out, go to /login" answer and look like nothing happened.
  // Instant signal (Helan, 2026-11-19: "a couple seconds"): sign-up saves a random code on the account;
  // the confirm page (usually on the phone) reads it and sends "confirmed" on a Supabase Realtime channel
  // named after it; this page listens on that channel and signs in right away. Messages still arrive while
  // the window isn't in front. The code only tells this page to try its own email and password.
  const pairRef = useRef("");
  const tryInRef = useRef<() => Promise<boolean>>(async () => false);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!sent || !password) return;
    const supabase = createClient();
    let done = false;
    let busyTry = false;
    const tryIn = async () => {
      if (done) return true;
      if (busyTry) return false;
      busyTry = true;
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      busyTry = false;
      if (error || done) return false;
      done = true;
      window.location.replace("/");
      return true;
    };
    tryInRef.current = tryIn;
    const timer = setInterval(tryIn, 12000);
    const stop = setTimeout(() => clearInterval(timer), 30 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === "visible") tryIn(); };
    const onFocus = () => { tryIn(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onFocus);
    let channel: BroadcastChannel | null = null;
    try { channel = new BroadcastChannel("docketr-auth"); channel.onmessage = () => tryIn(); } catch {}
    const live = pairRef.current
      ? supabase.channel(`confirm-${pairRef.current}`).on("broadcast", { event: "confirmed" }, () => { tryIn(); }).subscribe()
      : null;
    return () => {
      done = true;
      clearInterval(timer);
      clearTimeout(stop);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onFocus);
      channel?.close();
      if (live) supabase.removeChannel(live);
    };
  }, [sent, email, password]);

  async function checkNow() {
    setChecking(true);
    setError("");
    const ok = await tryInRef.current();
    if (!ok) setError("Not confirmed yet. Tap \"Confirm my email\" in the email first, then try again.");
    setChecking(false);
  }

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
      pairRef.current = crypto.randomUUID();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${location.origin}/auth/callback`, data: { pair: pairRef.current } },
      });
      if (error) setError(error.message);
      // Email already has a confirmed account: Supabase sends no email and returns a user with no
      // identities. Say so and switch to Sign in with the email filled in (Helan, 2026-11-19).
      else if (data.user && data.user.identities?.length === 0) {
        setMode("in");
        setStep("email");
        setPassword("");
        setNote("You already have an account with this email. Sign in below, or use \"Forgot password?\" if you don't remember your password.");
      }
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
            We sent a confirmation link to <b>{email}</b>. You can open it on your phone. Once you confirm, this page signs you in by itself. The email can take a few minutes, so look in spam too.
          </p>
          <p className="auth-hint" style={{ textAlign: "center" }}>Waiting for you to confirm…</p>
          <button type="button" className="auth-submit" onClick={checkNow} disabled={checking}>
            {checking ? "Checking…" : "I've confirmed my email"}
          </button>
          {error && <p className="auth-msg err">{error}</p>}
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
