"use client";

// Where the "Confirm my email" and "Reset password" links in emails land.
//
// The check runs here in the browser, not on the server, because phone mail apps open links in the
// background to preview them. A server check used the one-time token up during that preview, so the
// person's real tap said "expired" (seen 2026-11-19). Previews don't run this page's code, so now only a
// real tap counts.
//
// Confirm sign up: confirms the email, then signs this device OUT again and says thank you. The person
// usually signed up on a computer and taps the link on their phone; the computer's "Check your email"
// page signs itself in (Helan, 2026-11-19: confirm on the phone, be signed in on the computer).
// Reset password: signs in on this device and opens /reset-password, as before.
// The old server route is in archive/docketr-app/auth-confirm-route-2026-11-19.ts.
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { PixelD } from "../../detail";

const TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

function Confirm() {
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<"checking" | "confirmed" | "used" | "bad">("checking");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return; // React runs effects twice in development; the token works once
    ran.current = true;
    const tokenHash = params.get("token_hash");
    const type = params.get("type") as EmailOtpType | null;
    if (!tokenHash || !type || !TYPES.includes(type)) { setState("bad"); return; }
    const rawNext = params.get("next") ?? (type === "recovery" ? "/reset-password" : "/");
    const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

    (async () => {
      const supabase = createClient();
      const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
      if (error) { setState(type === "recovery" ? "bad" : "used"); return; }
      if (type === "recovery" || type === "magiclink" || type === "invite") { router.replace(next); return; }
      // Email confirmed. Tell the waiting sign-up page (usually on the computer) right away, using the
      // code saved at sign-up (see login/page.tsx), then don't stay signed in on this device.
      const pair = data.user?.user_metadata?.pair;
      if (typeof pair === "string" && pair) {
        const live = supabase.channel(`confirm-${pair}`);
        await new Promise<void>((resolve) => {
          const give = setTimeout(resolve, 4000);
          live.subscribe((status) => { if (status === "SUBSCRIBED") { clearTimeout(give); resolve(); } });
        });
        await live.send({ type: "broadcast", event: "confirmed", payload: {} }).catch(() => {});
        await supabase.removeChannel(live);
      }
      // Email Helan about the new sign-up (api/notify-signup checks it's really new). Don't let a slow
      // or failed alert hold up the thank-you page for more than a few seconds.
      if (type === "signup" || type === "email") {
        await Promise.race([
          fetch("/api/notify-signup", { method: "POST" }).catch(() => {}),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      }
      await supabase.auth.signOut({ scope: "local" });
      try { new BroadcastChannel("docketr-auth").postMessage("confirmed"); } catch {}
      setState("confirmed");
    })();
  }, [params, router]);

  return (
    <div className="auth">
      <div className="auth-logo">
        <PixelD />
        <span className="wordmark">docketr</span>
      </div>
      <div className="auth-card">
        {state === "checking" && <h1>One moment…</h1>}
        {state === "confirmed" && (
          <>
            <h1>Email confirmed</h1>
            <p className="auth-msg">
              Thank you for confirming your email. Go back to the page where you signed up: it will sign you in by itself in a few seconds.
            </p>
            <Link href="/login?confirmed=1" className="auth-switch">Signed up here? Sign in</Link>
          </>
        )}
        {state === "used" && (
          <>
            <h1>Already confirmed</h1>
            <p className="auth-msg">
              This link was already used, so your email is most likely confirmed. Go back to the page where you signed up: it will sign you in by itself. If it doesn&apos;t, sign in below.
            </p>
            <Link href="/login?confirmed=1" className="auth-submit">Sign in</Link>
          </>
        )}
        {state === "bad" && (
          <>
            <h1>Link not working</h1>
            <p className="auth-msg">This link has expired or is incomplete. Try signing in, or ask for a new link.</p>
            <Link href="/login" className="auth-submit">Go to sign in</Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function ConfirmPage() {
  return (
    <Suspense>
      <Confirm />
    </Suspense>
  );
}
