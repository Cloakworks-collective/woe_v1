"use client";

import { useEffect, type RefObject } from "react";
import { charCount } from "@/lib/engine/chatLimits";

/** How close to the limit the ring starts counting down out loud. */
const WARN_AT = 20;

/**
 * Hold a field to `max` characters the way X does: you may type past it, but
 * the form will not send until you trim. The browser's own constraint check
 * does the refusing (`setCustomValidity`), so every way of sending — the
 * button, Enter, ⌘/Ctrl+Enter — is stopped alike, and the reason is said.
 *
 * Returns what the counter needs. The field's `data-over-limit` attribute dims
 * the form's send button (globals.css).
 */
export function useCharLimit(
  ref: RefObject<HTMLTextAreaElement | HTMLInputElement | null>,
  value: string,
  max: number,
) {
  const count = charCount(value);
  const over = count - max;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setCustomValidity(over > 0 ? `${over} character${over === 1 ? "" : "s"} over the ${max} limit. Trim it to send.` : "");
    if (over > 0) el.setAttribute("data-over-limit", "");
    else el.removeAttribute("data-over-limit");
  }, [ref, over, max]);
  return { count, over, max };
}

/**
 * The counter ring. Empty field: nothing. Filling up: a ring that fills.
 * The last WARN_AT: amber, with the number left. Past the limit: red, with
 * how far over, as a negative.
 */
export function CharRing({ count, max }: { count: number; max: number }) {
  if (count === 0) return null;
  const left = max - count;
  const state = left < 0 ? "over" : left <= WARN_AT ? "warn" : "ok";
  const r = 9;
  const c = 2 * Math.PI * r;
  const filled = Math.min(1, count / max) * c;
  return (
    <span className={`char-ring char-ring-${state}`} aria-live="polite">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r={r} className="char-ring-track" />
        {state !== "over" && (
          <circle
            cx="11"
            cy="11"
            r={r}
            className="char-ring-fill"
            strokeDasharray={`${filled} ${c}`}
            transform="rotate(-90 11 11)"
          />
        )}
      </svg>
      {state !== "ok" && <span className="char-ring-num">{left}</span>}
      <span className="sr-only">
        {left < 0 ? `${-left} characters over the limit` : `${left} characters left`}
      </span>
    </span>
  );
}
