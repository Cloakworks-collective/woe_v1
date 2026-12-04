"use client";

// A bot's character: the voice fed to its prompts and the numbers its rules
// obey (bots/types.ts, `Character`). Choosing a temper loads that temper's
// default into the form — nothing is stored until "Save character", and the
// bot server clamps every field on the way in.

import { useState } from "react";
import type { Character, Temper } from "@/bots/types";

/** One text field per number. Attacks a day is a pair in the character and two fields in the form. */
type Fields = Record<Exclude<keyof Character, "attacksPerDay"> | "attacksGoal" | "attacksCeiling", string>;

const toFields = (c: Character): Fields => ({
  temper: c.temper,
  voice: c.voice,
  grudgeHelpAt: String(c.grudgeHelpAt),
  grudgeRetaliateAt: String(c.grudgeRetaliateAt),
  grudgeForgiveDays: String(c.grudgeForgiveDays),
  clanmateOneIn: String(c.clanmateOneIn),
  allyOneIn: String(c.allyOneIn),
  giftShare: String(c.giftShare),
  depositShare: String(c.depositShare),
  // A character saved before attacks a day existed has none: the bot server falls back to its temper's.
  attacksGoal: String(c.attacksPerDay?.[0] ?? ""),
  attacksCeiling: String(c.attacksPerDay?.[1] ?? ""),
});

const NUMBERS: { key: keyof Fields; label: string; note: string; min: number; max: number; step: number }[] = [
  { key: "grudgeHelpAt", label: "Helps revenge after", note: "attacks from one ruler before it helps others take revenge", min: 1, max: 1000, step: 1 },
  { key: "grudgeRetaliateAt", label: "Retaliates after", note: "attacks from one ruler before it goes after them itself", min: 1, max: 1000, step: 1 },
  { key: "grudgeForgiveDays", label: "Forgives after", note: "quiet days", min: 1, max: 60, step: 1 },
  { key: "clanmateOneIn", label: "Grants a clanmate", note: "one request in this many", min: 1, max: 100, step: 1 },
  { key: "allyOneIn", label: "Grants an ally", note: "one request in this many", min: 1, max: 100, step: 1 },
  { key: "giftShare", label: "Gives away per day", note: "share of a resource, 0 to 1", min: 0, max: 1, step: 0.01 },
  { key: "depositShare", label: "Deposits per day", note: "share of a resource, 0 to 1", min: 0, max: 1, step: 0.01 },
  { key: "attacksGoal", label: "Attacks a day, goal", note: "what it tries to reach when it finds opportune targets", min: 0, max: 40, step: 1 },
  { key: "attacksCeiling", label: "Attacks a day, ceiling", note: "never passed; the goal is kept at or below it", min: 0, max: 40, step: 1 },
];

export function CharacterEditor({
  botId,
  character,
  defaults,
  action,
}: {
  botId: string;
  character: Character;
  defaults: Record<Temper, Character>;
  action: (formData: FormData) => Promise<void>;
}) {
  const [f, setF] = useState<Fields>(() => toFields(character));
  const set = (key: keyof Fields, value: string) => setF((old) => ({ ...old, [key]: value }));

  return (
    <form action={action}>
      <input type="hidden" name="botId" value={botId} />
      <label className="flat-field">
        <span>Temper</span>
        <select
          name="temper"
          value={f.temper}
          // Choosing a temper loads its whole default: voice and numbers.
          onChange={(e) => setF(toFields(defaults[e.target.value as Temper]))}
          aria-label="Temper"
        >
          {(Object.keys(defaults) as Temper[]).map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <span className="flat-note">Choosing one loads that temper&apos;s default below. Nothing is stored until you save.</span>
      </label>
      <label className="flat-field">
        <span>Voice</span>
        <textarea name="voice" rows={4} maxLength={600} value={f.voice} onChange={(e) => set("voice", e.target.value)} style={{ width: "100%" }} />
        <span className="flat-note">Fed into every prompt. Players are never told a bot&apos;s character.</span>
      </label>
      <div className="flat-row" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
        {NUMBERS.map((n) => (
          <label className="flat-field flat-shrink" key={n.key}>
            <span>{n.label}</span>
            <input
              name={n.key}
              type="number"
              min={n.min}
              max={n.max}
              step={n.step}
              value={f[n.key]}
              onChange={(e) => set(n.key, e.target.value)}
              style={{ width: 110 }}
            />
            <span className="flat-note" style={{ maxWidth: 150 }}>{n.note}</span>
          </label>
        ))}
      </div>
      <button className="flat-btn" type="submit">Save character</button>
    </form>
  );
}
