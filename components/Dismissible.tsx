"use client";

import { useState, type ReactNode } from "react";

/**
 * A banner the player can close. Closing hides it for this page view only —
 * nothing is remembered, so a refresh brings it back while the trouble it
 * reports is still real (the server decides whether it is shown at all).
 */
export function Dismissible({ children, label = "Close this notice" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="dismissible">
      {children}
      <button type="button" className="dismiss-x" aria-label={label} title={label} onClick={() => setOpen(false)}>
        ×
      </button>
    </div>
  );
}
