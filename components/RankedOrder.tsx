"use client";

import { useEffect, useState, useTransition } from "react";
import { cmdAction } from "@/app/actions";
import { useFlash } from "@/components/FlashProvider";

/**
 * One standing order, as a list the ruler arranges.
 *
 * The first entry is served first. Drag a row, or use its arrows (touch and
 * keyboard); the new order is sent the moment a row lands. "Restore the
 * default" appears once the list has been moved off it.
 *
 * With `hold`, a tick-box above the list stands the whole order down: the list
 * greys out and cannot be moved until the box is cleared again.
 */
export function RankedOrder({
  icon,
  title,
  why,
  command,
  path,
  current,
  standard,
  items,
  hold,
}: {
  icon: string;
  title: string;
  why?: React.ReactNode;
  /** The pipeline command; it reads the list from `order`, comma-separated. */
  command: string;
  path: string;
  current: string[];
  /** The default arrangement. */
  standard: readonly string[];
  items: Record<string, { name: string; does: string }>;
  /** A switch that stands the order down; its command reads `held`. */
  hold?: { command: string; held: boolean; label: string; does: string };
}) {
  const [list, setList] = useState(current);
  const [held, setHeld] = useState(hold?.held ?? false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const notify = useFlash();

  // The server's word replaces ours whenever it changes.
  const saved = current.join(",");
  useEffect(() => setList(saved.split(",")), [saved]);
  useEffect(() => setHeld(hold?.held ?? false), [hold?.held]);

  const send = (cmd: string, field: string, value: string) =>
    start(async () => {
      const form = new FormData();
      form.set("__cmd", cmd);
      form.set("__path", path);
      form.set(field, value);
      const result = await cmdAction(null, form);
      // Only failures are announced: the list itself shows a success.
      if (result && !result.ok) notify(result);
    });

  const commit = (next: string[]) => {
    setList(next);
    if (next.join(",") !== saved) send(command, "order", next.join(","));
  };
  const moved = (from: number, to: number) => {
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };

  const isStandard = list.join(",") === standard.join(",");
  return (
    <li className="order">
      <div className="order-head">
        <span className="order-name">
          {icon} {title}
        </span>
        <span className={`order-state${held ? "" : " is-on"}`}>
          {held ? hold!.label : `${items[list[0]!]!.name} first`}
        </span>
      </div>
      {why && <p className="order-why">{why}</p>}

      {hold && (
        <label className="rank-hold">
          <input
            type="checkbox"
            checked={held}
            disabled={pending}
            onChange={(e) => {
              setHeld(e.target.checked);
              send(hold.command, "held", String(e.target.checked));
            }}
          />
          <span>
            <b>{hold.label}</b> — {hold.does}
          </span>
        </label>
      )}

      <ol className={`rank-list${held ? " is-held" : ""}`} aria-label={title}>
        {list.map((key, i) => (
          <li
            key={key}
            className={`rank-item${dragging === i ? " is-dragging" : ""}`}
            draggable={!held}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", key);
              setDragging(i);
            }}
            onDragOver={(e) => {
              if (dragging === null) return;
              e.preventDefault();
              // The row follows the pointer; nothing is sent until it is dropped.
              if (dragging !== i) {
                setList(moved(dragging, i));
                setDragging(i);
              }
            }}
            onDrop={(e) => e.preventDefault()}
            onDragEnd={() => {
              setDragging(null);
              commit(list);
            }}
          >
            <span className="rank-grip" aria-hidden="true">⠿</span>
            <span className="rank-place">{i + 1}</span>
            <span className="rank-text">
              <span className="rank-name">{items[key]!.name}</span>
              <span className="rank-does">{items[key]!.does}</span>
            </span>
            <span className="rank-arrows">
              <button
                type="button"
                disabled={held || i === 0}
                aria-label={`Move ${items[key]!.name} up`}
                onClick={() => commit(moved(i, i - 1))}
              >
                ▲
              </button>
              <button
                type="button"
                disabled={held || i === list.length - 1}
                aria-label={`Move ${items[key]!.name} down`}
                onClick={() => commit(moved(i, i + 1))}
              >
                ▼
              </button>
            </span>
          </li>
        ))}
      </ol>

      <div className="rank-foot">
        <span className="muted">
          {held ? "Standing down — clear the box to arrange the list." : "Drag a row, or use its arrows. Saved as you go."}
        </span>
        {!isStandard && !held && (
          <button type="button" className="rank-reset" onClick={() => commit([...standard])}>
            Restore the default
          </button>
        )}
      </div>
    </li>
  );
}
