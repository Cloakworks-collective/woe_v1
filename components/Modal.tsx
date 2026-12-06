"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * THE modal. Every confirmation in the game is drawn by this one component, so
 * they all look and behave alike: the parchment panel over a dimmed page, a
 * title, the briefing, and the two buttons — "not yet" on the left, the order
 * on the right. Escape and a click on the dimmed page close it; focus lands
 * inside so it is reachable by keyboard alone.
 *
 * Drawn into <body> (a portal), never inside its caller: a button usually
 * sits inside a tooltip's wrapper, and a modal left in there kept that
 * tooltip open on top of it.
 *
 * Callers: ConfirmDialog (a button that opens a briefing and submits a
 * command) and Btn's `confirm` (a submit button that asks first).
 */
export function Modal({
  title,
  children,
  onClose,
  actions,
}: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  /** The buttons, cancel first. */
  actions: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="cdlg-scrim" onClick={onClose} role="presentation">
      <div
        className="cdlg"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId} className="cdlg-title">
          {title}
        </h3>
        {children}
        <div className="cdlg-actions">{actions}</div>
      </div>
    </div>,
    document.body,
  );
}
