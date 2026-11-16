// Where the "Confirm your email" and "Reset password" links in emails land (after the email template is
// pointed here: see DEPLOY-VERCEL.md). The link carries a one-time token that proves who owns the email,
// so it signs the person in on ANY browser or phone, with nothing else needed. Then it opens the app.
import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Where to go after signing in. Only allow paths on this site (starts with a single "/").
  const rawNext = searchParams.get("next") ?? (type === "recovery" ? "/reset-password" : "/");
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    // Expired or already used (links work once). The person can just sign in, or ask for a new link.
    return NextResponse.redirect(`${origin}/login?expired=1`);
  }
  return NextResponse.redirect(`${origin}/login`);
}
