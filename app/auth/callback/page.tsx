"use client";

// Where Google and Discord send the player back.
//
// The provider returns a one-time code in the URL. The browser's Supabase
// client trades it for a session as it starts up — in the browser, like every
// other sign-in call (spec/auth.md §3) — and then the server finishes the job:
// creating the account on first sight and handing over a guest's kingdom.

import { useEffect, useState } from "react";
import { completeSignIn } from "@/app/actions";
import { authBrowserClient } from "@/lib/supabase/browser";

export default function AuthCallbackPage() {
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const denied = params.get("error_description") ?? params.get("error");
      if (denied) return setFailed(denied);

      const supabase = authBrowserClient();
      if (!supabase) return setFailed("Sign-in is not configured here.");

      // getSession waits for the client to finish starting up, which is when
      // it exchanges the code in the URL.
      const { data, error } = await supabase.auth.getSession();
      if (cancelled) return;
      if (error || !data.session) return setFailed(error?.message ?? "That sign-in did not take.");
      await completeSignIn(params.get("next") ?? "");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="gate-wait">
      {failed ? (
        <>
          <h1>The gate stayed shut</h1>
          <p role="alert">{failed}</p>
          <p>
            <a href="/login">← Back to the gate</a>
          </p>
        </>
      ) : (
        <>
          <h1>Opening the gate…</h1>
          <p>The herald is checking your seal.</p>
        </>
      )}
    </main>
  );
}
