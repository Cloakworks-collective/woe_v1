"use client";

// The founding form — where a stranger becomes a guest.
//
// Nothing is created for a visitor until they submit this. On submit, and only
// if nobody is signed in, the BROWSER asks Supabase for an anonymous session
// and then hands the form to the server. Doing the sign-in here rather than in
// the server action is deliberate: Supabase limits anonymous sign-ins per IP
// address, and from the server every player would share the deployment's
// (spec/auth.md §3).
//
// With no Supabase configured (zero-setup dev) the server action mints a local
// guest itself, so this simply passes the form through.

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { createEmpire } from "@/app/actions";
import { authBrowserClient } from "@/lib/supabase/browser";

function explain(message: string): string {
  if (/anonymous sign-?ins are disabled/i.test(message)) {
    return "Guest play is not switched on for this realm yet. Sign in below instead.";
  }
  if (/rate limit|too many/i.test(message)) {
    return "Too many new kingdoms from this address just now. Wait a little, or sign in below.";
  }
  return `The gate would not open: ${message}`;
}

export function FoundingForm({ children }: { children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);

  async function found(formData: FormData) {
    setError(null);
    // Checked here as well as on the server, so a blank name does not cost a
    // sign-in — and an anonymous user — that founds nothing.
    if (String(formData.get("name") ?? "").trim().length < 2) {
      setError("Name your empire (2+ letters).");
      return;
    }
    const supabase = authBrowserClient();
    if (supabase) {
      // Ask Supabase, not the cookie. A session token stays valid for up to an
      // hour after its user is deleted — which is exactly the state of a guest
      // whose 72 hours just ran out. Founding on that token would bind the new
      // kingdom to a sign-in that no longer exists.
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        const { error: failed } = await supabase.auth.signInAnonymously();
        if (failed) {
          setError(explain(failed.message));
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
