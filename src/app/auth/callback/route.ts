// Where email confirmation links (and Google sign-in) land.
// Swaps the one-time code in the link for a real signed-in session, then opens the app.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Where to go after signing in. Only allow paths on this site (starts with a single "/").
  const rawNext = searchParams.get("next") ?? "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    // The link was valid but this browser can't finish the sign-in (for example the email was opened in a
    // different browser or app than the one used to sign up). The email is still confirmed, so say so.
    return NextResponse.redirect(`${origin}/login?confirmed=1`);
  }
  return NextResponse.redirect(`${origin}/login`);
}
