"use client";

// Google — for a returning player, and for a guest saving their kingdom. The
// same button does both: "save" is an ordinary sign-in, and the server moves
// the guest's empire to whichever account comes back (app/actions.ts:
// beginSave → completeSignIn). Email codes and Discord come later.
//
// The sign-in call is made from here, in the browser (spec/auth.md §3).

import { useState } from "react";
import { beginSave, completeSignIn } from "@/app/actions";
import { authClient } from "@/lib/authClient";


function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function explain(message: string): string {
  if (/provider not found|not enabled|unsupported provider/i.test(message)) {
    return "That sign-in is not switched on for this realm yet.";
  }
  if (/rate limit|too many/i.test(message)) return "Too many tries just now — wait a minute and try again.";
  return message;
}

export function SignInButtons({ next = "" }: { next?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withGoogle() {
    setError(null);
    setBusy(true);
    // Remember a guest before their session is replaced — see claim.ts.
    await beginSave();
    const { error: failed } = await authClient.signIn.social({
      provider: "google",
      callbackURL: `/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      errorCallbackURL: "/auth/callback",
    });
    if (failed) {
      setError(explain(failed.message ?? "Sign-in failed."));
      setBusy(false);
    }
    // On success the browser is already leaving for Google.
  }

  return (
    <div className="gate-keys">
      {error && (
        <p className="mst-gate-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="gate-key" disabled={busy} onClick={withGoogle}>
        <span className="gate-key-mark"><GoogleMark /></span>
        <span>{busy ? "Opening Google…" : "Continue with Google"}</span>
      </button>
    </div>
  );
}
