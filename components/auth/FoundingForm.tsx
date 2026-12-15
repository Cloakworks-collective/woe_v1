"use client";

// The founding form — where a stranger becomes a guest.
//
// Nothing is created for a visitor until they submit this. On submit, and only
// if nobody is signed in, the BROWSER asks Better Auth for an anonymous
// session and then hands the form to the server. Doing the sign-in here rather
// than in the server action keeps rate limits per player address, not per
// server (spec/auth.md §3).
//
// With no real sign-in configured (zero-setup dev, `signIn` false) the server
// action mints a local guest itself, so this simply passes the form through.

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { createEmpire } from "@/app/actions";
import { authClient } from "@/lib/authClient";

function explain(message: string): string {
  if (/anonymous/i.test(message) && /disabled|not enabled|not found/i.test(message)) {
    return "Guest play is not switched on for this realm yet. Sign in below instead.";
  }
  if (/rate limit|too many/i.test(message)) {
    return "Too many new kingdoms from this address just now. Wait a little, or sign in below.";
  }
  return `The gate would not open: ${message}`;
}

export function FoundingForm({ children, signIn }: { children: ReactNode; signIn: boolean }) {
  const [error, setError] = useState<string | null>(null);

  async function found(formData: FormData) {
    setError(null);
    // Checked here as well as on the server, so a blank name does not cost a
    // sign-in — and an anonymous user — that founds nothing.
    if (String(formData.get("name") ?? "").trim().length < 2) {
      setError("Name your empire (2+ letters).");
      return;
    }
    if (signIn) {
      // Ask the server, bypassing the cookie cache: a guest whose 72 hours
      // just ran out has a cached session for a user that no longer exists,
      // and founding on it would bind the kingdom to nothing.
      const { data } = await authClient.getSession({ query: { disableCookieCache: true } });
      if (!data?.user) {
        await authClient.signOut().catch(() => {});
        const { error: failed } = await authClient.signIn.anonymous();
        if (failed) {
          setError(explain(failed.message ?? "Sign-in failed."));
          return;
        }
      }
    }
    await createEmpire(formData);
  }

  return (
    <form action={found} style={{ display: "contents" }}>
      {error && (
        <p className="mst-gate-error" role="alert">
          {error}
        </p>
      )}
      {children}
    </form>
  );
}

/** The submit button, aware of its own form — so a slow sign-in reads as
 *  "working", not as a dead click that invites a second one. */
export function RaiseButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="mst-raise" type="submit" disabled={pending} aria-busy={pending}>
      {pending ? "Opening the gate…" : label}
    </button>
  );
}
