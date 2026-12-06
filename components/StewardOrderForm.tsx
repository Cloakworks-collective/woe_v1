"use client";

// A standing order for the Steward, written as one sentence:
//
//   Once [your gold reaches] [50,000], the Steward will [train] [100] [light] [footmen].
//
// Only the fields the chosen condition and action read are on screen, and the
// order is read back in plain words before it is given. A row of ready-made
// orders fills the form in one click.

import { useState } from "react";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";

type WhenKind = "gold" | "resource" | "building" | "research";
type ThenKind = "trainTroops" | "trainSpies" | "trainScouts" | "trainEngineers" | "build" | "setTax";

interface Choice {
  id: string;
  name: string;
}

interface Draft {
  whenKind: WhenKind;
  whenAmount: number;
  whenResource: string;
  whenBuilding: string;
  whenField: string;
  whenLevel: number;
  thenKind: ThenKind;
  thenCount: number;
  thenType: string;
  thenTier: string;
  thenBuilding: string;
  thenRatePct: number;
}

const RESOURCES = ["food", "wood", "stone", "ore"];
const TROOPS: Choice[] = [
  { id: "footman", name: "footmen" },
  { id: "archer", name: "archers" },
  { id: "cavalry", name: "cavalry" },
];
const TIERS = ["light", "medium", "heavy"];
const WHEN_LABEL: Record<WhenKind, string> = {
  gold: "your gold reaches",
  resource: "a stock reaches",
  building: "a building reaches",
  research: "a research field reaches",
};
const THEN_LABEL: Record<ThenKind, string> = {
  trainTroops: "train troops",
  trainEngineers: "train siege engineers",
  trainSpies: "train spies",
  trainScouts: "train scouts",
  build: "raise a building",
  setTax: "set the tax rate",
};

const n = (x: number) => x.toLocaleString("en-US");

/** The order, read back in plain words. */
function sentence(d: Draft, buildings: Choice[], fields: Choice[]): string {
  const name = (list: Choice[], id: string) => list.find((c) => c.id === id)?.name ?? id;
  const once =
    d.whenKind === "gold" ? `your gold reaches ${n(d.whenAmount)}`
    : d.whenKind === "resource" ? `your ${d.whenResource} reaches ${n(d.whenAmount)}`
    : d.whenKind === "building" ? `${name(buildings, d.whenBuilding)} reaches level ${d.whenLevel}`
    : `${name(fields, d.whenField)} reaches level ${d.whenLevel}`;
  const troop = TROOPS.find((t) => t.id === d.thenType)?.name ?? d.thenType;
  const then =
    d.thenKind === "trainTroops" ? `train ${n(d.thenCount)} ${d.thenTier} ${troop}`
    : d.thenKind === "trainEngineers" ? `train ${n(d.thenCount)} siege engineers`
    : d.thenKind === "trainSpies" ? `train ${n(d.thenCount)} spies`
    : d.thenKind === "trainScouts" ? `train ${n(d.thenCount)} scouts`
    : d.thenKind === "build" ? `raise ${name(buildings, d.thenBuilding)} one level`
    : `set the tax to ${d.thenRatePct}%`;
  const how = d.thenKind.startsWith("train") ? ", a batch at a time as gold and beds allow, until all are trained" : ", once";
  return `Once ${once}, the Steward will ${then}${how}.`;
}

export function StewardOrderForm({
  buildings,
  fields,
  examples,
  full,
}: {
  buildings: Choice[];
  fields: Choice[];
  /** Ready-made orders: a label and the draft it fills in. */
  examples: { label: string; draft: Partial<Draft> }[];
  /** No room for another order. */
  full: boolean;
}) {
  const blank: Draft = {
    whenKind: "gold",
    whenAmount: 50_000,
    whenResource: "wood",
    whenBuilding: buildings[0]?.id ?? "",
    whenField: fields[0]?.id ?? "",
    whenLevel: 2,
    thenKind: "trainTroops",
    thenCount: 100,
    thenType: "footman",
    thenTier: "light",
    thenBuilding: buildings[0]?.id ?? "",
    thenRatePct: 50,
  };
  const [d, setD] = useState<Draft>(blank);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const training = d.thenKind.startsWith("train");

  return (
    <div className="sof">
      <div className="sof-examples" aria-label="Ready-made orders">
        <span className="sof-examples-head">Start from:</span>
        {examples.map((e) => (
          <button key={e.label} type="button" className="btn btn-mini" onClick={() => setD({ ...blank, ...e.draft })}>
            {e.label}
          </button>
        ))}
      </div>

      <CmdForm name="orderAdd" path="/steward" inline={false}>
        <div className="sof-line">
          <span className="sof-word">Once</span>
          <select name="whenKind" aria-label="Condition" value={d.whenKind} onChange={(e) => set("whenKind", e.target.value as WhenKind)}>
            {(Object.keys(WHEN_LABEL) as WhenKind[]).map((k) => (
              <option key={k} value={k}>{WHEN_LABEL[k]}</option>
            ))}
          </select>
          {d.whenKind === "resource" && (
            <select name="whenResource" aria-label="Which stock" value={d.whenResource} onChange={(e) => set("whenResource", e.target.value)}>
              {RESOURCES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          )}
          {d.whenKind === "building" && (
            <select name="whenBuilding" aria-label="Which building" value={d.whenBuilding} onChange={(e) => set("whenBuilding", e.target.value)}>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          {d.whenKind === "research" && (
            <select name="whenField" aria-label="Which field" value={d.whenField} onChange={(e) => set("whenField", e.target.value)}>
              {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          )}
          {d.whenKind === "gold" || d.whenKind === "resource" ? (
            <input name="whenAmount" type="number" min={1} aria-label="Amount" className="sof-num" value={d.whenAmount} onChange={(e) => set("whenAmount", num(e.target.value))} />
          ) : (
            <>
              <span className="sof-word">level</span>
              <input name="whenLevel" type="number" min={1} aria-label="Level" className="sof-num sof-small" value={d.whenLevel} onChange={(e) => set("whenLevel", num(e.target.value))} />
            </>
          )}
          <span className="sof-word">,</span>
        </div>

        <div className="sof-line">
          <span className="sof-word">the Steward will</span>
          <select name="thenKind" aria-label="Action" value={d.thenKind} onChange={(e) => set("thenKind", e.target.value as ThenKind)}>
            {(Object.keys(THEN_LABEL) as ThenKind[]).map((k) => (
              <option key={k} value={k}>{THEN_LABEL[k]}</option>
            ))}
          </select>
          {training && (
            <input name="thenCount" type="number" min={1} aria-label="How many" className="sof-num" value={d.thenCount} onChange={(e) => set("thenCount", num(e.target.value))} />
          )}
          {d.thenKind === "trainTroops" && (
            <>
              <select name="thenTier" aria-label="Tier" value={d.thenTier} onChange={(e) => set("thenTier", e.target.value)}>
                {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select name="thenType" aria-label="Troop" value={d.thenType} onChange={(e) => set("thenType", e.target.value)}>
                {TROOPS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </>
          )}
          {d.thenKind === "build" && (
            <select name="thenBuilding" aria-label="Building to raise" value={d.thenBuilding} onChange={(e) => set("thenBuilding", e.target.value)}>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          {d.thenKind === "setTax" && (
            <>
              <input name="thenRatePct" type="number" min={0} max={100} aria-label="Tax percent" className="sof-num sof-small" value={d.thenRatePct} onChange={(e) => set("thenRatePct", Math.min(100, num(e.target.value)))} />
              <span className="sof-word">%</span>
            </>
          )}
        </div>

        <p className="sof-preview" aria-live="polite">📜 {sentence(d, buildings, fields)}</p>
        <Btn className="btn" disabled={full} title={full ? "Ten orders stand already — remove one first." : undefined}>
          🪶 Give the order
        </Btn>
      </CmdForm>
    </div>
  );
}
