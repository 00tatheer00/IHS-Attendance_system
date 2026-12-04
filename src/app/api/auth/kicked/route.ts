import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { STUDENT_SESSION_COOKIE } from "@/lib/auth";
import { env } from "@/lib/env";

/**
 * Signs out ONLY the current device (never touching the newer device's session)
 * and sends the student back to /login with a clear message.
 */
export async function GET(request: NextRequest) {
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "?reason=other-device";
  const response = NextResponse.redirect(login);

  try {
    const supabase = createServerClient(env.supabaseUrl(), env.supabaseAnonKey(), {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Still clear cookies below even if Supabase client throws.
  }

  for (const c of request.cookies.getAll()) {
    if (c.name === STUDENT_SESSION_COOKIE || /-auth-token(?:\.\d+)?$/.test(c.name)) {
      response.cookies.delete(c.name);
    }
  }
  return response;
}
