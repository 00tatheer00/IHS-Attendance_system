import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const STUDENT_SESSION_COOKIE = "ihs_student_session";

/** `sub` (user id) from a JWT without a network call. */
function jwtSubject(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8"));
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

function isMissingColumnError(error: { code?: string; message?: string } | null) {
  return error?.code === "42703" || /active_session_id/i.test(error?.message ?? "");
}

function isAuthRejection(error: { code?: string; message?: string; status?: number } | null) {
  if (!error) return false;
  if (error.status === 401 || error.status === 403) return true;
  if (error.code === "PGRST116" || error.code === "PGRST301" || error.code === "PGRST302") return true;
  return /jwt|token|expired|not authenticated|permission denied/i.test(error.message ?? "");
}

export type Viewer = {
  userId: string;
  profile: Profile;
  supabase: Awaited<ReturnType<typeof createClient>>;
  accessToken: string;
};

type ViewerState = { viewer: Viewer; kicked: false } | { viewer: null; kicked: boolean };

/**
 * Current user + profile, memoised per request.
 *
 * Fast path: the user id is read from the session cookie (no round trip to
 * Supabase Auth). This is safe because the very next query — the profile —
 * is sent with that same access token, and the database verifies the token
 * signature and enforces RLS (`id = auth.uid()`); a forged or expired token
 * returns no profile, so the viewer is treated as signed out. The proxy
 * refreshes expiring tokens before pages render.
 */
const getViewerState = cache(async (): Promise<ViewerState> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token ?? null;
  const userId = accessToken ? jwtSubject(accessToken) : null;
  if (!userId || !accessToken) return { viewer: null, kicked: false };

  let { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, full_name, must_change_password, active_session_id")
    .eq("id", userId)
    .single<Profile>();

  // Rollout safety: keep portal working before the active_session_id migration is applied.
  if (error && isMissingColumnError(error)) {
    const fallback = await supabase
      .from("profiles")
      .select("id, role, full_name, must_change_password")
      .eq("id", userId)
      .single<Profile>();
    profile = fallback.data ? { ...fallback.data, active_session_id: null } : null;
    error = fallback.error;
  }

  // Only treat auth/not-found rejections as signed out; let transient network errors
  // reach the error boundary instead of bouncing a signed-in student back to /login.
  if (error && !isAuthRejection(error)) {
    throw error;
  }
  if (!profile) return { viewer: null, kicked: false };

  if (profile.role === "student" && profile.active_session_id) {
    const cookieStore = await cookies();
    const deviceSession = cookieStore.get(STUDENT_SESSION_COOKIE)?.value;
    if (deviceSession !== profile.active_session_id) {
      return { viewer: null, kicked: true };
    }
  }

  return { viewer: { userId, profile, supabase, accessToken }, kicked: false };
});

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const state = await getViewerState();
  return state.viewer;
});

export async function requireStaff() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.profile.role === "student") redirect("/portal");
  return viewer;
}

export async function requireStudent() {
  const state = await getViewerState();
  if (state.kicked) redirect("/api/auth/kicked");
  if (!state.viewer) redirect("/login");
  if (state.viewer.profile.role !== "student") redirect("/dashboard");
  return state.viewer;
}

/** For server actions: throws instead of redirecting. */
export async function assertStaff() {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role === "student") throw new Error("Not allowed");
  return viewer;
}

/**
 * The owner is the first administrator — the account created on /setup.
 * Only the owner may permanently delete attendance (a single class or a
 * whole day); other admins (e.g. management) cannot.
 */
export const ownerUserId = cache(async (): Promise<string | null> => {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
});

export const isOwner = cache(async () => {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role !== "admin") return false;
  return (await ownerUserId()) === viewer.userId;
});
