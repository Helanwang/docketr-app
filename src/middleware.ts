// Runs before every page. Two jobs: keep the user's sign-in fresh,
// and send anyone who isn't signed in to /login.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next(); // not set up yet; the home page explains

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const onLogin = request.nextUrl.pathname === "/login";
  if (request.nextUrl.pathname === "/privacy" || request.nextUrl.pathname === "/terms") return response; // public pages
  if (request.nextUrl.pathname.startsWith("/s/")) return response; // public share links
  if (request.nextUrl.pathname === "/map/demo" || request.nextUrl.pathname === "/demo-lease.pdf") return response; // sample map and its sample PDF, no account needed
  if (request.nextUrl.pathname === "/r/manage") return response; // email link page; checks its own signature
  // Sign-in links (email confirmation, password reset, Google) arrive here with nobody signed in yet.
  // They must reach their own route, which signs the person in; sending them to /login first broke them.
  if (request.nextUrl.pathname.startsWith("/auth/")) return response;
  if (!data.user && !onLogin) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (data.user && onLogin) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  // Skip static files, icons and the API (the API checks sign-in itself and returns JSON errors).
  matcher: ["/((?!_next/static|_next/image|api/|icon|apple-icon|manifest|.*\\.(?:png|svg|ico)$).*)"],
};
