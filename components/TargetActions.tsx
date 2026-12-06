import { Btn } from "./Btn";
import Link from "next/link";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { ACTION_TURNS, ATTACK_MODE_INFO, SCOUT_OPS, SPY_OPS, SPYING } from "@/lib/constants";
import {
  allModesBlocked,
  covertBlocked,
  defaultMode,
  modeBlocked,
  truceBreakWarning,
  type TargetState,
} from "@/lib/constants/attackGating";

/**
 * The per-empire actions on the ladder — three native <details> popovers, so
 * no client JS. Attack, Scout and Spy each get their own, because they cost
 * different currencies, carry very different risk, and are almost never weighed
 * against one another: stacking them behind a single "Act" made you read all
 * three every time you wanted one of them.
 *
 * Each one opens a WRIT: a carved nameplate carrying the target's name, a wax
 * seal in the arm's own colour pressed into it, and the order beneath. The
 * three arms wear three plaques from the kit — blood red for the army, forest
 * green for the rangers, dark oak for the shadows — so which button you are
 * about to press is legible at a glance from a row forty deep in the ladder.
 * They used to be three identical red buttons opening three identical beige
 * boxes; the box was also the last piece of raw browser furniture left in a
 * game that is otherwise built out of one pixel-art kit.
 *
 * The full console (with the confirm step and your own strength) lives on the
 * empire's profile; this is the quick order from a list of forty rows. The
 * pipeline validates every strike — this just gathers it.
 */
export function TargetActions({
  target,
  revengeOpen,
  guild,
  lodge,
  state,
  last,
  hint,
  only,
  path = "/rankings",
}: {
  target: { id: string; name: string };
  path?: string;
  revengeOpen: boolean;
  guild: number;
  lodge: number;
  /** Show a single arm. The ladder is reached three ways — "Attack", "Spy" and
   *  "Scout" in the sidebar — and arriving by one of them should not put the
   *  other two orders under your cursor forty times over. Unset shows all. */
  only?: "attack" | "scout" | "spy";
  /** Shield / vacation / revenge. Gated by the SAME rules as the profile's
   *  War Council (lib/constants/attackGating) so the two can never disagree. */
  state?: TargetState;
  /** Your last covert order per arm — a repeat is one click, not three. */
  last?: { scoutOp?: string; scoutAgents?: number; scoutTurns?: number; spyOp?: string; spyAgents?: number; spyTurns?: number };
  hint?: string;
}) {
  const t: TargetState = state ?? { revengeOpen };
  const covertStop = covertBlocked(t);
  const spyStop = covertBlocked(t, "spy");
  // Re-open on the last order, but only while it is still unlocked.
  const lastScout = SCOUT_OPS.find((o) => o.id === last?.scoutOp && lodge >= o.level)?.id ?? "";
  const lastSpy = SPY_OPS.find((o) => o.id === last?.spyOp && guild >= o.level)?.id ?? "";
  const marchStop = allModesBlocked(t);

  return (
    <div className="act-row-group">
      {/* THREE controls, not one menu with three sections. Marching, scouting
          and spying cost different currencies, carry different risk, and are
          almost never chosen against each other — stacking them behind one
          "Act" made you read all three every time you wanted one. */}
      {(!only || only === "attack") && (
      <details className="act act-army">
        <summary
          className={marchStop ? "act-btn is-off" : "act-btn"}
          title={marchStop ?? `March on ${target.name}`}
        >
          ⚔ Attack
        </summary>
        <div className="act-menu" role="menu">
          <Crown eyebrow="War order" name={target.name} />
          <div className="act-body">
            {/* WHY, in words. A blocked writ used to grey every control and
                keep its reason in a `title` attribute, so the page said "no"
                and refused to say why unless you hovered and waited. The
                strength hint stands down while a hard block is showing — one
                red line at a time. */}
            {marchStop ? (
              <p className="act-blocked">
                <span aria-hidden="true">🔒</span> {marchStop}
              </p>
            ) : (
              hint && (
                <p className="act-hint">
                  <span aria-hidden="true">⚠</span> {hint}
                </p>
              )
            )}

            <div className="act-section">
              <span className="act-head">Send the army</span>
              {t.truceWith && !marchStop && (
                <p className="act-hint act-truce">
                  <span aria-hidden="true">🗡</span> {truceBreakWarning(t.truceWith)}
                </p>
              )}
                <CmdForm name="attack" path={path} inline={false}>
                  <input type="hidden" name="targetId" value={target.id} />
                  {t.truceWith && <input type="hidden" name="breakTruce" value="1" />}
                  {/* One dropdown, not four buttons. A kind you cannot use
                      stays in the list, greyed, with its reason beside it —
                      Revenge until someone has struck you. */}
                  <select
                    name="mode"
                    aria-label={`Kind of attack against ${target.name}`}
                    className="act-select"
                    defaultValue={defaultMode(t)}
                  >
                    {(["raid", "siege", "bombard", "revenge"] as const).map((m) => {
                      const why = modeBlocked(m, t);
                      const label = m === "siege" ? "Castle attack" : m[0].toUpperCase() + m.slice(1);
                      return (
                        <option key={m} value={m} disabled={Boolean(why)} title={why ?? ATTACK_MODE_INFO[m].tip}>
                          {label}
                          {why ? ` — ${why.replace(/\.$/, "").toLowerCase()}` : ""}
                        </option>
                      );
                    })}
                  </select>
                  <ReqTip
                    down
                    heading={`Strike ${target.name}`}
                    body={`March your army in the kind of attack picked above — raid for goods, castle attack for gold, bombard to breach the wall and burn the town, or take a revenge blow. Costs ${ACTION_TURNS.ATTACK_COST} action turns.`}
                  >
                    <Btn
                      className={marchStop ? "btn btn-no act-go" : "btn act-go"}
                      disabled={Boolean(marchStop)}
                    >
                      {t.truceWith && !marchStop ? "Break the truce and strike" : `Strike — ${ACTION_TURNS.ATTACK_COST} turns`}
                    </Btn>
                  </ReqTip>
                </CmdForm>
            </div>
          </div>

          <div className="act-foot">
            <Link className="act-exit" href={`/empire/${target.id}`}>
              Their profile — the full War Council
              <span className="act-exit-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </div>
      </details>
      )}

      {/* Scouts: they read a realm and are never caught. */}
      {(!only || only === "scout") && (
      <details className="act act-ranger">
        <summary className={covertStop ? "act-btn is-off" : "act-btn"} title={covertStop ?? `Scout ${target.name}`}>
          🏹 Scout
        </summary>
        <div className="act-menu" role="menu">
          <Crown eyebrow="Ranger order" name={target.name} />
          <div className="act-body">
            {covertStop && (
              <p className="act-blocked">
                <span aria-hidden="true">🔒</span> {covertStop}
              </p>
            )}
            <div className="act-section">
              <span className="act-head">Send the scouts</span>
              <p className="act-note">
                Never caught. You choose the scouts and the turns: too few turns and they refuse, too
                few scouts and the report cannot be trusted. <Link href="/guide#scouting">How scouting works</Link>
              </p>
              <CmdForm name="covert" path={path} inline={false}>
                <input type="hidden" name="targetId" value={target.id} />
                <select name="op" aria-label={`Scout operation against ${target.name}`} className="act-select" defaultValue={lastScout}>
                  <option value="" disabled>
                    {lodge < 1 ? "No missions — build a Ranger's Lodge" : "Choose what to look for…"}
                  </option>
                  {SCOUT_OPS.map((op) => (
                    <option key={op.id} value={op.id} disabled={lodge < op.level}>
                      L{op.level} · {op.name}
                      {lodge < op.level ? " (locked)" : ""}
                    </option>
                  ))}
                </select>
                <div className="act-row">
                  <input
                    name="agents"
                    placeholder="Scouts"
                    aria-label="Scouts to send"
                    defaultValue={last?.scoutAgents ? String(last.scoutAgents) : ""}
                    size={6}
                    inputMode="numeric"
                    className="act-input"
                    required
                  />
                  <input
                    name="turns"
                    placeholder="Turns"
                    aria-label="Spy turns to give them"
                    defaultValue={last?.scoutTurns ? String(last.scoutTurns) : ""}
                    size={6}
                    inputMode="numeric"
                    className="act-input"
                    required
                  />
                  <ReqTip
                    down
                    heading={`Scout ${target.name}`}
                    body="Pick a mission, a number of scouts and a number of spy turns. A bigger or better-watched realm needs more scouts. A harder mission costs more turns for each scout. Give too few turns and they refuse to ride; send too few scouts and they come back with nothing. Either way some turns are lost. Turns above the least they will ride for stand in for scouts."
                  >
                    <Btn className={covertStop ? "btn btn-no act-go" : "btn act-go"} disabled={Boolean(covertStop)}>
                      Send scouts
                    </Btn>
                  </ReqTip>
                </div>
              </CmdForm>
            </div>
          </div>
        </div>
      </details>
      )}

      {/* Spies: over the wall, and a caught one names you. Both arms spend
          from the same pool of spy turns. */}
      {(!only || only === "spy") && (
      <details className="act act-shadow">
        <summary className={spyStop ? "act-btn is-off" : "act-btn"} title={spyStop ?? `Send spies against ${target.name}`}>
          🗡 Spy
        </summary>
        <div className="act-menu" role="menu">
          <Crown eyebrow="Shadow order" name={target.name} />
          <div className="act-body">
            {spyStop && (
              <p className="act-blocked">
                <span aria-hidden="true">🔒</span> {spyStop}
              </p>
            )}
            <div className="act-section">
              <span className="act-head">Send the spies</span>
              <p className="act-note">
                Over the wall, to burn, steal and break. You choose the spies and the turns. If one
                is caught, they learn your name. <Link href="/guide#shadows">How spying works</Link>
              </p>
              {t.truceWith && !spyStop && (
                <p className="act-hint act-truce">
                  <span aria-hidden="true">🗡</span> A truce stands with {t.truceWith}. Spies may go, and if one is
                  caught the truce is broken and the marks are yours.
                </p>
              )}
              <CmdForm name="covert" path={path} inline={false}>
                <input type="hidden" name="targetId" value={target.id} />
                <select name="op" aria-label={`Spy operation against ${target.name}`} className="act-select" defaultValue={lastSpy}>
                  <option value="" disabled>
                    {guild < 1 ? "No missions — build a Shadow Guild" : "Choose a mission…"}
                  </option>
                  {SPY_OPS.map((op) => (
                    <option key={op.id} value={op.id} disabled={guild < op.level}>
                      L{op.level} · {op.name}
                      {guild < op.level ? " (locked)" : ""}
                    </option>
                  ))}
                </select>
                <div className="act-row">
                  <input
                    name="agents"
                    placeholder="Spies"
                    aria-label="Spies to send"
                    defaultValue={last?.spyAgents ? String(last.spyAgents) : ""}
                    size={6}
                    inputMode="numeric"
                    className="act-input"
                    required
                  />
                  <input
                    name="turns"
                    placeholder="Turns"
                    aria-label="Spy turns to give them"
                    defaultValue={last?.spyTurns ? String(last.spyTurns) : ""}
                    size={6}
                    inputMode="numeric"
                    className="act-input"
                    required
                  />
                  <ReqTip
                    down
                    heading={`Send spies against ${target.name}`}
                    body={`Pick a mission, a number of spies and a number of spy turns. A bigger or better-watched realm needs more spies for full strength; a thin party does less and loses more, and one that would lose over ${Math.round(SPYING.DEATHS.REFUSE_ABOVE * 100)}% refuses to go. Give too few turns and they refuse as well. Turns above the least they will go for add power and save lives: at ${SPYING.PATIENCE.MAX_MULTIPLE}× the least, nobody is caught. One caught spy names you and opens their revenge.`}
                  >
                    <Btn className={spyStop ? "btn btn-no act-go" : "btn act-go"} disabled={Boolean(spyStop)}>
                      Send spies
                    </Btn>
                  </ReqTip>
                </div>
              </CmdForm>
            </div>
          </div>

          <div className="act-foot">
            <Link className="act-exit" href={`/messages?with=${target.id}`}>
              Send them a letter instead
              <span className="act-exit-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </div>
      </details>
      )}
    </div>
  );
}

/**
 * The head of the writ: a carved nameplate from the wood kit carrying who the
 * order is against, with a wax seal in the arm's colour pressed into its lower
 * edge. The seal is the one thing on this popover that exists purely to say
 * what it is — an order you send, not a form you fill in — so it is decoration
 * on purpose, aria-hidden, and nothing depends on it having rendered.
 */
function Crown({ eyebrow, name }: { eyebrow: string; name: string }) {
  return (
    <div className="act-crown">
      <span className="act-eyebrow">{eyebrow}</span>
      <span className="act-title">{name}</span>
      <span className="act-seal" aria-hidden="true" />
    </div>
  );
}
