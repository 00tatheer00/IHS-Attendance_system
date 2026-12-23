import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refreshes the Supabase session cookie on every navigation and keeps
 * signed-out visitors away from protected areas. Role checks (teacher vs
 * student) happen in the layouts, which can read the profile.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // not configured yet: let pages show setup help

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const path = request.nextUrl.pathname;
  const hasAuthCookie = request.cookies.getAll().some((c) => /-auth-token(?:\.\d+)?$/.test(c.name) && Boolean(c.value));
  if (path === "/" && !hasAuthCookie) return response;

  const { data, error } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const isProtected = path.startsWith("/dashboard") || path.startsWith("/portal") || path.startsWith("/scan");

  if (!signedIn && isProtected) {
    const isPrefetch =
      request.headers.get("next-router-prefetch") === "1" || request.headers.get("purpose") === "prefetch";

    // Never drop a signed-in user to /login on a transient network error or
    // prefetch request (which would poison the client router cache for that link).
    if (hasAuthCookie && (isPrefetch || (error && isAuthRetryableFetchError(error)))) {
      return response;
    }

    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  // Only routes that need a signed-in user. Public pages (/, /d/*, /s/*) skip
  // this entirely, so they never wait on Supabase Auth.
  matcher: ["/", "/dashboard/:path*", "/scan/:path*", "/portal/:path*", "/login", "/setup", "/api/:path*"],
};
