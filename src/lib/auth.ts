import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";
import { OWNER_HIDDEN_DEPARTMENTS } from "@/config/institute";

/** `sub` (user id) from a JWT without a network call. */
function jwtSubject(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8"));
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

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
export const getViewer = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  const userId = data.session ? jwtSubject(data.session.access_token) : null;
  if (!userId) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, full_name, must_change_password")
    .eq("id", userId)
    .single<Profile>();
  if (!profile) return null;
  return { userId, profile, supabase };
});

export async function requireStaff() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.profile.role === "student") redirect("/portal");
  return viewer;
}

export async function requireStudent() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.profile.role !== "student") redirect("/dashboard");
  return viewer;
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
export const isOwner = cache(async () => {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role !== "admin") return false;
  const { data } = await createAdminClient()
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id === viewer.userId;
});

/** Department codes hidden from the current viewer's dashboard (see OWNER_HIDDEN_DEPARTMENTS). */
export const hiddenDepartmentCodes = cache(async (): Promise<Set<string>> => ((await isOwner()) ? new Set(OWNER_HIDDEN_DEPARTMENTS) : new Set()));
