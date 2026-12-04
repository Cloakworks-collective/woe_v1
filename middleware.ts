// Keeps the Supabase session fresh.
//
// An access token lives about an hour. Server Components cannot write cookies,
// so without this a player would be signed out mid-session the first time a
// page render — rather than an action — met an expired token. Middleware CAN
// write cookies, so it refreshes here, before anything renders.
//
// `getClaims` verifies the token against the project's public signing key
// locally; it only reaches Supabase when the token actually needs refreshing.
//
// In zero-setup dev mode (no Supabase keys) this does nothing at all.

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseAuthEnabled } from "@/lib/supabase/env";

export async function middleware(request: NextRequest) {
  if (!supabaseAuthEnabled()) return NextResponse.next({ request });
  // Nobody to refresh: a request with no session cookie is a stranger or an
  // API key, and neither needs a round of token handling.
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  // Everything except static files, art, and the two machine endpoints that
  // carry no session (the cron tick and Stripe's webhook).
  matcher: ["/((?!_next/static|_next/image|art/|favicon.ico|icon.png|apple-icon.png|api/tick|api/stripe/webhook).*)"],
};
