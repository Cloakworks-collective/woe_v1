"use client";

import { useCallback, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { glyphs } from "@/components/Glyph";
import { Modal } from "@/components/Modal";

/** What a button asks before it submits: drawn by the shared Modal. */
export interface BtnConfirm {
  title: ReactNode;
  /** The briefing: what this costs, in the player's own terms. */
  body: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: string;
}

/**
 * A submit button that knows its form is in flight. While the server action
 * runs it disables itself and shows a spinning hourglass (the action-turns
 * glyph) so every command click gives instant feedback. Drop-in replacement
 * for <button> inside any CmdForm / server-action form.
 *
 * `confirm` makes it ask first, in the game's own modal (never the browser's
 * `window.confirm`): for PERMANENT buttons — discharge, dismissal, giving up
 * the solo crown — where the tooltip explains the price but a stray tap on a
 * phone would still pay it. The modal's confirm button submits this button's
 * own form, so the form's fields go with it.
 */
export function Btn({
  children,
  className = "btn",
  disabled,
  confirm,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { confirm?: BtnConfirm }) {
  const { pending } = useFormStatus();
  const [asking, setAsking] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const agreed = useRef(false);
  const close = useCallback(() => setAsking(false), []);

  return (
    <>
      <button
        {...rest}
        ref={ref}
        onClick={(e) => {
          if (confirm && !agreed.current) {
            e.preventDefault();
            setAsking(true);
            return;
          }
          agreed.current = false;
          onClick?.(e);
        }}
        className={`${className}${pending ? " btn-pending" : ""}`}
        disabled={disabled || pending}
      >
        {pending && (
          <span className="btn-hourglass" aria-hidden="true">
            ⌛
          </span>
        )}
        {glyphs(children)}
      </button>
      {asking && confirm && (
        <Modal
          title={confirm.title}
          onClose={close}
          actions={
            <>
              <button type="button" className="btn btn-no" onClick={close}>
                {confirm.cancelLabel ?? "Not yet"}
              </button>
              <button
                type="button"
                className="btn cdlg-go"
                onClick={() => {
                  setAsking(false);
                  agreed.current = true;
                  // Submit this button's own form, as this button.
                  ref.current?.form?.requestSubmit(ref.current);
                }}
              >
                {confirm.confirmLabel}
              </button>
            </>
          }
        >
          {confirm.body}
        </Modal>
      )}
    </>
  );
}
