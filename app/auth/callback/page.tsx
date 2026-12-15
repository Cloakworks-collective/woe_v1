"use client";

// Where Google sends the player back, after Better Auth has set the session
// (/api/auth/callback/google redirects here). The server finishes the job:
// creating the account on first sight and handing over a guest's kingdom.

import { useEffect, useState } from "react";
import { completeSignIn } from "@/app/actions";

export default function AuthCallbackPage() {
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const denied = params.get("error_description") ?? params.get("error");
    if (denied) return setFailed(denied.replace(/_/g, " "));
    completeSignIn(params.get("next") ?? "").catch((e) => {
      // completeSignIn redirects by throwing; anything else is a real failure.
      if (!String(e?.digest ?? "").startsWith("NEXT_REDIRECT")) setFailed("That sign-in did not take.");
    });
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
