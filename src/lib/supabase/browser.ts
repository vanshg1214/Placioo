import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { env } from "@/lib/env";

let client: SupabaseClient | undefined;

/** Singleton Supabase client for client components. Uses the public anon key only. */
export function getBrowserSupabase(): SupabaseClient {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error("Supabase is not configured. See .env.example.");
  }
  client ??= createBrowserClient(env.supabaseUrl, env.supabaseAnonKey);
  return client;
}
