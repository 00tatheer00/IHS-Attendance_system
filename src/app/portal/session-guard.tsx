"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createRealtimeClient } from "@/lib/supabase/client";

/**
 * Watches the student's profile for a newer login on another device and
 * refreshes the active route when the app returns to the foreground.
 */
export function SessionGuard({
  userId,
  sessionId,
  accessToken,
}: {
  userId: string;
  sessionId: string | null;
  accessToken: string;
}) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createRealtimeClient(accessToken);
    const channel = supabase
      .channel(`profile-session:${userId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${userId}` }, (payload) => {
        const nextSession = (payload.new as { active_session_id?: string | null } | null)?.active_session_id ?? null;
        if (nextSession && nextSession !== sessionId) {
          window.location.replace("/api/auth/kicked");
        }
      })
      .subscribe();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 150);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [userId, sessionId, accessToken, router]);

  return null;
}
