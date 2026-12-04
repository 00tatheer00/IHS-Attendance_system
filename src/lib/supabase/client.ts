"use client";
import { createBrowserClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | undefined;
let realtimeClient: SupabaseClient | undefined;
let realtimeToken: string | null = null;

/** Browser client (singleton). Acts as the signed-in user; RLS applies. */
export function createClient() {
  client ??= createBrowserClient(env.supabaseUrl(), env.supabaseAnonKey());
  return client;
}

/**
 * Realtime-only client using the server-provided access token.
 * Skips GoTrue auto-refresh so browser visibility ticks never race with
 * proxy.ts or wipe auth cookies on slow mobile networks.
 */
export function createRealtimeClient(accessToken: string | null) {
  realtimeToken = accessToken;
  if (!realtimeClient) {
    realtimeClient = createSupabaseClient(env.supabaseUrl(), env.supabaseAnonKey(), {
      accessToken: async () => realtimeToken,
    });
  } else {
    void realtimeClient.realtime.setAuth(accessToken);
  }
  return realtimeClient;
}
