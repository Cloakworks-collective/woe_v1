// The server's view of the browser's Supabase session.
//
// Built per request from the request's cookies, with the ANON key: this client
// exists to answer "whose session is this" and nothing else. Data access stays
// on the service-role client in lib/server/store.ts.

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseAuthEnabled } from "./env";

/** Null in zero-setup dev mode. */
export async function authServerClient(): Promise<SupabaseClient | null> {
  if (!supabaseAuthEnabled()) return null;
  const jar = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        // A Server Component may not set cookies; only actions and route
        // handlers can. Refreshing the session is middleware's job, so a
        // refused write here loses nothing.
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          /* rendering — middleware.ts has already refreshed the session */
        }
      },
    },
  });
}
