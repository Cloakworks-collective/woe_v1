"use client";

// The browser's Supabase client — sign-in only.
//
// Every sign-in call is made from HERE, not from a server action. Supabase
// limits anonymous sign-ins and email codes per IP address; called from the
// server, every player would share the deployment's addresses and one busy
// hour would lock out every guest (spec/auth.md §3).
//
// It never reads or writes game data: every table denies the anon key. The
// session it obtains is stored in cookies, which is how the server sees it.

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseAuthEnabled } from "./env";

let client: SupabaseClient | null = null;

/** Null in zero-setup dev mode, where there is no Supabase to talk to. */
export function authBrowserClient(): SupabaseClient | null {
  if (!supabaseAuthEnabled()) return null;
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return client;
}
