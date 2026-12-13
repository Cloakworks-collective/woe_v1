"use client";

import { useEffect, useRef, useState } from "react";
import { useFormReset } from "@/components/CmdForm";
import { CharRing, useCharLimit } from "@/components/CharLimit";

/**
 * The composing box for letters and the halls.
 *
 * A letter is not a chat line — people write paragraphs, quote terms, list
 * what they want for the ore. A one-line <input> made all of that invisible
 * while you typed it. This is the same auto-emptying field as TextInput (a
 * sent letter must not sit in the box looking unsent), grown to a real
 * textarea: Enter makes a newline, ⌘/Ctrl+Enter sends.
 */
export function TextArea({
  name,
  ariaLabel,
  placeholder,
  maxLength,
  rows = 4,
}: {
  name: string;
  ariaLabel: string;
  placeholder?: string;
  /** A soft limit, as on X: typing past it is allowed, sending is not. */
  maxLength?: number;
  rows?: number;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const doneCount = useFormReset();
  const max = maxLength ?? Infinity;
  const { count, over } = useCharLimit(ref, value, max);

  useEffect(() => {
    if (doneCount > 0) setValue("");
  }, [doneCount]);

  // Past the limit, the overflow is shaded where it stands. A textarea can't
  // colour part of its text, so a mirror behind it draws the same words with
  // the overflow marked, and the textarea above it is see-through.
  const chars = [...value];
  const fits = over > 0 ? chars.slice(0, maxLength).join("") : value;
  const spill = over > 0 ? chars.slice(maxLength).join("") : "";

  return (
    <div className="comms-write">
      <div className="comms-write-field">
        {over > 0 && (
          <div ref={mirror} className="comms-write-box comms-write-mirror" aria-hidden="true">
            {fits}
            <mark>{spill}</mark>
            {"\n"}
          </div>
        )}
        <textarea
          ref={ref}
          name={name}
          rows={rows}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onScroll={(e) => {
            if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              const form = ref.current?.form;
              // An over-long letter says why instead of silently not sending.
              if (form && !form.reportValidity()) return;
              form?.requestSubmit();
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={`comms-write-box${over > 0 ? " comms-write-over" : ""}`}
        />
      </div>
      {maxLength && (
        <div className={`comms-write-meta${over > 0 ? " comms-write-meta-over" : ""}`}>
          <span className="comms-write-limit" role={over > 0 ? "alert" : undefined}>
            {over > 0
              ? `${over} character${over === 1 ? "" : "s"} over the ${maxLength} limit — trim to send`
              : `${maxLength} characters max`}
          </span>
          <span className="comms-write-count">
            <CharRing count={count} max={maxLength} />
            <span>⌘/Ctrl+Enter sends</span>
          </span>
        </div>
      )}
    </div>
  );
}
