import Link from "next/link";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { Btn } from "@/components/Btn";
import { ACTION_TURNS, ATTACK_MODE_INFO, SCOUT_OPS, SPY_OPS, SPYING } from "@/lib/constants";
import {
  allModesBlocked,
  covertBlocked,
  defaultMode,
  modeBlocked,
  truceBreakWarning,
  type TargetState,
} from "@/lib/constants/attackGating";

/** The card has room for a few words, not a sentence. */
const shortWhy = (why: string) =>
  /shield/i.test(why) ? "shielded" : /vacation/i.test(why) ? "on vacation" : "no open window";

/**
 * The war council — the three things you can DO to another empire, on the
 * empire's own page.
 *
 * This replaces the `<details>` popover the ladder used. A popover is right for
 * a row in a list of forty; it is wrong here, where you have arrived
 * deliberately to act on ONE empire and the console is the reason you came.
 * Everything is open, side by side, and nothing has to be clicked to be read.
 *
 * Still no client JS. Attack modes are radios wearing card labels, so the
 * choice is a big obvious target and the selected one lights up — CSS does the
 * whole job (`input:checked + .wc-mode`).
 */

const MODES: { id: "raid" | "siege" | "revenge" | "bombard"; icon: string; name: string; blurb: string }[] = [
  { id: "raid", icon: "🐎", name: "Raid", blurb: "Field battle. Takes goods." },
  { id: "siege", icon: "🏰", name: "Castle", blurb: "The full assault. Takes gold." },
  { id: "bombard", icon: "💥", name: "Bombard", blurb: "Engines only. Breaches, then burns." },
  { id: "revenge", icon: "🗡", name: "Revenge", blurb: "They may not yield." },
];

export function WarCouncil({
  target,
  revengeOpen,
  guild,
  lodge,
  turns,
  spyTurns,
  yours,
  last,
  state,
}: {
  target: { id: string; name: string };
  revengeOpen: boolean;
  guild: number;
  lodge: number;
  /** The viewer's purses, so the cost of an order is never a surprise. */
  turns: number;
  spyTurns: number;
  /** What YOU would be sending. The console showed the price of an order but
   *  never the stakes — you were deciding whether to attack an empire whose
   *  strength reads "Moderate" while unable to see your own at all. */
  yours: { regulars: number; footmen: number; archers: number; cavalry: number; stamina: number; experience: number };
  /** Your last covert order per arm, so a repeat is one click instead of three. */
  last?: { scoutOp?: string; scoutAgents?: number; scoutTurns?: number; spyOp?: string; spyAgents?: number; spyTurns?: number };
  /** Shield / vacation / revenge — the same facts both consoles gate on. */
  state: TargetState;
}) {
  const path = `/empire/${target.id}`;
  const blocked = allModesBlocked(state);
  const covertStop = covertBlocked(state);
  const spyStop = covertBlocked(state, "spy");
  const opening = defaultMode(state);
  const canMarch = turns >= ACTION_TURNS.ATTACK_COST && !blocked;
  const scoutsLocked = lodge < 1;
  const spiesLocked = guild < 1;
  // Only re-open on a remembered op if the house that unlocks it still stands
  // at that level — a preselected locked option submits nothing.
  const rememberedScout =
    SCOUT_OPS.find((o) => o.id === last?.scoutOp && lodge >= o.level)?.id ?? "";
  const rememberedSpy = SPY_OPS.find((o) => o.id === last?.spyOp && guild >= o.level)?.id ?? "";

  return (
    <section className="wc" aria-label={`Act against ${target.name}`}>
      <header className="wc-head">
        <h3>⚔ The War Council</h3>
        <div className="wc-purses">
          <span className={turns < ACTION_TURNS.ATTACK_COST ? "wc-purse is-low" : "wc-purse"}>
            ⏳ {turns} action turns
          </span>
          <span className={spyTurns < 1 ? "wc-purse is-low" : "wc-purse"}>🗝 {spyTurns} spy turns</span>
          <span className={yours.stamina < 50 ? "wc-purse is-low" : "wc-purse"} title="Your army's stamina — a delivery gate, not a bonus">
            ⚡ {yours.stamina}% stamina
          </span>
        </div>
      </header>

      {blocked && (
        <p className="wc-blocked" role="status">
          {blocked}
        </p>
      )}
      {state.truceWith && !blocked && (
        <p className="wc-blocked" role="status">
          🗡 {truceBreakWarning(state.truceWith)} Marching from here sends the order as confirmed. Spies may
          go, and break the truce only if one is caught.
        </p>
      )}

      <div className="wc-grid">
        {/* ── March ─────────────────────────────────────────────────────── */}
        <CmdForm name="attack" path={path} inline={false}>
          <div className="wc-card wc-march">
            <div className="wc-card-head">
              <span className="wc-card-title">March the army</span>
              <span className="wc-cost">{ACTION_TURNS.ATTACK_COST} turns</span>
            </div>
            <input type="hidden" name="targetId" value={target.id} />
            {state.truceWith && <input type="hidden" name="breakTruce" value="1" />}

            <div className="wc-modes">
              {MODES.map((m) => {
                // One rule for both consoles — see lib/constants/attackGating.
                const why = modeBlocked(m.id, state);
                const disabled = Boolean(why);
                const checked = m.id === opening;
                return (
                  <label
                    key={m.id}
                    className={`wc-mode-wrap${disabled ? " is-disabled" : ""}`}
                    title={why ?? ATTACK_MODE_INFO[m.id].tip}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value={m.id}
                      defaultChecked={checked}
                      disabled={disabled}
                      className="wc-radio"
                    />
                    <span className="wc-mode">
                      <span className="wc-mode-icon" aria-hidden="true">
                        {m.icon}
                      </span>
                      <b>{m.name}</b>
                      <small>{disabled ? shortWhy(why!) : m.blurb}</small>
                    </span>
                  </label>
                );
              })}
            </div>

            {/* TWO deliberate clicks. Marching is irreversible, costs
                {ACTION_TURNS.ATTACK_COST} turns, and the mode is one radio
                away from the wrong one — a single click was the most expensive
                misclick in the game. The review says what is actually being
                sent, which the console never showed before. */}
            {canMarch ? (
              <details className="wc-confirm">
                <summary className="btn wc-go">Strike…</summary>
                <div className="wc-review" role="group" aria-label="Confirm the order">
                  <p className="wc-review-line">
                    Sending <b>{yours.regulars.toLocaleString("en-US")}</b> regulars against{" "}
                    <b>{target.name}</b>.
                  </p>
                  <ul className="wc-review-list">
                    <li>
                      {yours.footmen.toLocaleString("en-US")} footmen ·{" "}
                      {yours.archers.toLocaleString("en-US")} archers ·{" "}
                      {yours.cavalry.toLocaleString("en-US")} cavalry
                    </li>
                    <li>
                      Stamina {yours.stamina}% · veterancy +{yours.experience.toFixed(1)}%
                    </li>
                    <li>
                      Costs {ACTION_TURNS.ATTACK_COST} of your {turns} action turns.
                    </li>
                  </ul>
                  <p className="wc-review-warn">
                    Losing regulars is the worst thing that can happen to you. There is no undo.
                  </p>
                  <Btn className="btn wc-commit">Confirm — send the army</Btn>
                </div>
              </details>
            ) : (
              <ReqTip
                heading={`Strike ${target.name}`}
                body="March in the mode chosen above. Raid for goods, castle for the treasury, bombard to breach the wall and burn the town, revenge to answer a blow."
                rows={[{ icon: <span className="costtip-ico">⏳</span>, label: "Action turns", need: ACTION_TURNS.ATTACK_COST, have: turns }]}
                disabledReason={blocked ?? "Not enough action turns."}
              >
                <Btn className="btn btn-no wc-go" disabled>
                  Strike
                </Btn>
              </ReqTip>
            )}
          </div>
        </CmdForm>

        {/* ── Rangers ───────────────────────────────────────────────────── */}
        <CmdForm name="covert" path={path} inline={false}>
          <div className="wc-card wc-scout">
            <div className="wc-card-head">
              <span className="wc-card-title">Send scouts</span>
              <span className="wc-cost">spy turns</span>
            </div>
            <p className="wc-lede">
              Never caught. Too few turns and they refuse; too few scouts and the report cannot be
              trusted. <Link href="/guide#scouting">How scouting works</Link>
            </p>
            <input type="hidden" name="targetId" value={target.id} />
            <select
              name="op"
              aria-label={`Scout operation against ${target.name}`}
              className="wc-select"
              defaultValue={rememberedScout}
              disabled={scoutsLocked}
            >
              <option value="" disabled>
                {scoutsLocked ? "Build the Ranger's Lodge first" : "What to look for…"}
              </option>
              {SCOUT_OPS.map((op) => (
                <option key={op.id} value={op.id} disabled={lodge < op.level}>
                  L{op.level} · {op.name}
                  {lodge < op.level ? " (locked)" : ""}
                </option>
              ))}
            </select>
            <div className="wc-send">
              <input
                name="agents"
                placeholder="# scouts"
                aria-label="Scouts to send"
                inputMode="numeric"
                className="wc-input"
                defaultValue={last?.scoutAgents ? String(last.scoutAgents) : ""}
                disabled={scoutsLocked}
                required
              />
              <input
                name="turns"
                placeholder="# turns"
                aria-label="Spy turns to give them"
                inputMode="numeric"
                className="wc-input"
                defaultValue={last?.scoutTurns ? String(last.scoutTurns) : ""}
                disabled={scoutsLocked}
                required
              />
              <ReqTip
                heading={`Scout ${target.name}`}
                body="Pick a mission, a number of scouts and a number of spy turns. A bigger or better-watched realm needs more scouts. A harder mission costs more turns for each scout. Give too few turns and they refuse to ride; send too few scouts and they come back with nothing. Either way some turns are lost. Turns above the least they will ride for stand in for scouts."
                disabledReason={covertStop ?? (scoutsLocked ? "Build the Ranger's Lodge first. Its level unlocks the scouting missions." : undefined)}
              >
                <Btn className={scoutsLocked || covertStop ? "btn btn-no" : "btn wc-ghost"} disabled={scoutsLocked || Boolean(covertStop)}>
                  Send
                </Btn>
              </ReqTip>
            </div>
          </div>
        </CmdForm>

        {/* ── Shadows ───────────────────────────────────────────────────── */}
        <CmdForm name="covert" path={path} inline={false}>
          <div className="wc-card wc-spy">
            <div className="wc-card-head">
              <span className="wc-card-title">Send spies</span>
              <span className="wc-cost">spy turns</span>
            </div>
            <p className="wc-lede">
              Over the wall, to burn, steal and break. A caught spy names you.{" "}
              <Link href="/guide#shadows">How spying works</Link>
            </p>
            <input type="hidden" name="targetId" value={target.id} />
            <select
              name="op"
              aria-label={`Spy operation against ${target.name}`}
              className="wc-select"
              defaultValue={rememberedSpy}
              disabled={spiesLocked}
            >
              <option value="" disabled>
                {spiesLocked ? "Build the Shadow Guild first" : "Choose a mission…"}
              </option>
              {SPY_OPS.map((op) => (
                <option key={op.id} value={op.id} disabled={guild < op.level}>
                  L{op.level} · {op.name}
                  {guild < op.level ? " (locked)" : ""}
                </option>
              ))}
            </select>
            <div className="wc-send">
              <input
                name="agents"
                placeholder="# spies"
                aria-label="Spies to send"
                inputMode="numeric"
                className="wc-input"
                defaultValue={last?.spyAgents ? String(last.spyAgents) : ""}
                disabled={spiesLocked}
                required
              />
              <input
                name="turns"
                placeholder="# turns"
                aria-label="Spy turns to give them"
                inputMode="numeric"
                className="wc-input"
                defaultValue={last?.spyTurns ? String(last.spyTurns) : ""}
                disabled={spiesLocked}
                required
              />
              <ReqTip
                heading={`Send spies against ${target.name}`}
                body={`Pick a mission, a number of spies and a number of spy turns. A bigger or better-watched realm needs more spies for full strength; a thin party does less and loses more, and one that would lose over ${Math.round(SPYING.DEATHS.REFUSE_ABOVE * 100)}% refuses to go. Give too few turns and they refuse as well. Turns above the least they will go for add power and save lives: at ${SPYING.PATIENCE.MAX_MULTIPLE}× the least, nobody is caught. One caught spy names you and opens their revenge.`}
                disabledReason={spyStop ?? (spiesLocked ? "Build the Shadow Guild first. Its level unlocks the spy missions." : undefined)}
              >
                <Btn className={spiesLocked || spyStop ? "btn btn-no" : "btn"} disabled={spiesLocked || Boolean(spyStop)}>
                  Send
                </Btn>
              </ReqTip>
            </div>
          </div>
        </CmdForm>
      </div>

      <p className="wc-foot">
        <Link href={`/messages?with=${target.id}`}>✉ Send a letter instead</Link>
      </p>
    </section>
  );
}
