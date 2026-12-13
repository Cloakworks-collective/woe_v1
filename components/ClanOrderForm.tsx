"use client";

// The form that gives a clan order, or posts a request (spec/ai_bots.md,
// "Clan orders"). One component for both because they are the same shape: a
// kind, and only the fields that kind needs. It is a client component for that
// one reason — a field the kind does not use must not be in the form at all,
// or its stale value would be posted with the command.

import { useEffect, useRef, useState } from "react";
import { Btn } from "@/components/Btn";
import { CmdForm, useFormReset } from "@/components/CmdForm";
import { CharRing, useCharLimit } from "@/components/CharLimit";
import { MESSAGE_MAX_CHARS } from "@/lib/constants";
import {
  ASK_KINDS,
  ASK_KIND_LABEL,
  ORDER_KINDS,
  ORDER_KIND_LABEL,
  ORDER_MAX_HOURS,
  ORDER_RESOURCES,
  POSTURES,
  WORK_LABEL,
  askFields,
  hoursToTick,
  orderFields,
  standTicksFor,
} from "@/lib/clanOrders";
import type { ClanAskKind, ClanOrderKind } from "@/lib/engine/types";

export interface OrderOption {
  id: string;
  label: string;
}

export interface OrderTargetGroup {
  label: string;
  options: OrderOption[];
}

interface Props {
  mode: "order" | "ask";
  path: string;
  /** The tick the page was drawn at: "in 3 hours" is counted from here. */
  tick: number;
  /** Order only: the members who may be named, the viewer left out. */
  members?: OrderOption[];
  /** Rulers a scout, strike or support may name. */
  targets: OrderTargetGroup[];
}

const FIELD = { font: "14.5px Verdana", padding: 3 } as const;

export function ClanOrderForm(props: Props) {
  return (
    <CmdForm name={props.mode === "order" ? "clanOrder" : "clanAsk"} path={props.path}>
      <Fields {...props} />
    </CmdForm>
  );
}

function Fields({ mode, tick, members = [], targets }: Props) {
  const order = mode === "order";
  const [kind, setKind] = useState<string>(order ? "deposit" : "goods");
  const [hours, setHours] = useState("");
  const done = useFormReset();

  // A given order clears its hour, as the other fields clear themselves.
  useEffect(() => {
    if (done > 0) setHours("");
  }, [done]);

  const fields = order ? orderFields(kind as ClanOrderKind) : askFields(kind as ClanAskKind);
  const has = (f: (typeof fields)[number]) => fields.includes(f);
  const atTick = has("when") ? hoursToTick(tick, hours) : 0;
  const forTicks = has("when") ? standTicksFor(hours) : 0;
  const noTargets = targets.every((g) => g.options.length === 0);
  const noun = order ? "order" : "request";

  return (
    <>
      {order && (
        <select name="toId" aria-label="Who the order is for" style={FIELD}>
          <option value="all">Everyone</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      )}
      <select
        name="kind"
        aria-label={`Kind of ${noun}`}
        value={kind}
        onChange={(e) => setKind(e.target.value)}
        style={FIELD}
      >
        {order
          ? ORDER_KINDS.map((k) => (
              <option key={k} value={k}>
                {ORDER_KIND_LABEL[k]}
              </option>
            ))
          : ASK_KINDS.map((k) => (
              <option key={k} value={k}>
                {ASK_KIND_LABEL[k]}
              </option>
            ))}
      </select>

      {has("what") && (kind === "deposit" || kind === "goods") && (
        <select name="what" aria-label="Resource" style={FIELD}>
          {ORDER_RESOURCES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      )}
      {has("what") && kind === "build" && (
        <select name="what" aria-label="Clan work to build" style={FIELD}>
          {Object.entries(WORK_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )}
      {has("what") && kind === "posture" && (
        <select name="what" aria-label="Posture" style={FIELD}>
          {POSTURES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      )}
      {has("amount") && (
        <input
          name="amount"
          placeholder="amount"
          aria-label="Amount"
          inputMode="numeric"
          required
          size={9}
          style={FIELD}
        />
      )}
      {has("target") && (
        <select name="targetId" aria-label="Target ruler" required disabled={noTargets} style={FIELD}>
          {noTargets && <option value="">No other rulers</option>}
          {targets
            .filter((g) => g.options.length > 0)
            .map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
        </select>
      )}
      {has("when") && (
        <>
          <input
            type="number"
            min={0}
            max={ORDER_MAX_HOURS}
            step="any"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            placeholder="hours from now"
            aria-label="When, in hours from now"
            title={`Leave empty for no set time. ${ORDER_MAX_HOURS} hours at most.`}
            style={{ ...FIELD, width: 150 }}
          />
          {atTick > 0 && <input type="hidden" name="atTick" value={atTick} />}
          {forTicks > 0 && <input type="hidden" name="forTicks" value={forTicks} />}
        </>
      )}
      {(order || kind === "note") && (
        <OrderLine
          required={kind === "note"}
          placeholder={kind === "note" ? "The note" : "Add a line (optional)"}
          ariaLabel={kind === "note" ? "The note" : `A line to go with the ${noun}`}
        />
      )}
      <Btn className="btn">{order ? "Give order" : "Post request"}</Btn>
    </>
  );
}

/** The order's line of text: MESSAGE_MAX_CHARS characters, counted as you type. */
function OrderLine({ required, placeholder, ariaLabel }: { required: boolean; placeholder: string; ariaLabel: string }) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const { count } = useCharLimit(ref, value, MESSAGE_MAX_CHARS);
  const doneCount = useFormReset();
  useEffect(() => {
    if (doneCount > 0) setValue("");
  }, [doneCount]);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <input
        ref={ref}
        name="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        required={required}
        placeholder={placeholder}
        aria-label={ariaLabel}
        size={28}
        style={FIELD}
      />
      <CharRing count={count} max={MESSAGE_MAX_CHARS} />
    </span>
  );
}
