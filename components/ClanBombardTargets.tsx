// The war-front bombard board: for every clan you're at war with, its works
// with a per-work bombard button. Shared by the Clan War page (/clan/war) and
// the Clan Ranks page (/rankings/clans) so the action lives wherever you meet
// the enemy. `path` is where the command redirects back to.

import Link from "next/link";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ReqTip } from "@/components/CostTip";
import {
  ACTION_TURNS,
  BUILDING_INTEGRITY_FLOOR,
  CLAN_BUILDING_HEALTH_MULTIPLE,
  CLAN_REVENGES_PER_BOMBARD,
  CLAN_WORKS,
  REVENGE_WINDOW_HOURS,
  TICKS_PER_HOUR,
  TRUST,
  WONDER_CLOCK_MIN_HEALTH,
  type ClanWork,
} from "@/lib/constants";
import { truceStage, warHotAtTick, warIsHot, worksLevel, type Clan } from "@/lib/engine";
import { rebuiltOnRules } from "../lib/constants/rules";

const WORKS: Record<ClanWork, { label: string; note: string }> = rebuiltOnRules(() => ({
  storage: { label: "Clan Storage", note: "holds less; nothing more can be put in" },
  hall: { label: "Clan Hall", note: "shelters less tax for every member" },
  wonder: { label: "Clan Wonder", note: `every discount shrinks; under ${Math.round(WONDER_CLOCK_MIN_HEALTH * 100)}% it holds no victory clock` },
  beacon: { label: "Clan Beacon", note: "less grace next war, and a narrower watch" },
}));

export function ClanBombardTargets({
  mine,
  enemies,
  tick,
  turnsAvailable,
  path,
}: {
  /** The viewer's own clan. */
  mine: Clan;
  enemies: Clan[];
  tick: number;
  turnsAvailable: number;
  path: string;
}) {
  return (
    <div className="cbt">
      {enemies.map((enemy) => {
        const rows = CLAN_WORKS.map((key) => ({
          key,
          ...WORKS[key],
          level: worksLevel(enemy, key),
          integ: enemy.buildings.integrity[key] ?? 1,
        })).filter((r) => r.level > 0);

        // Why the whole clan cannot be fired on right now, if it cannot.
        const stage = truceStage(mine, enemy, tick);
        const hotAt = warHotAtTick(mine, enemy);
        const shut =
          stage === "hard"
            ? "A truce holds. No blow can land."
            : stage === "queued"
              ? "A truce is agreed and waits on the last revenges. Their works are not to be touched."
              : stage !== "soft" && !warIsHot(mine, enemy, tick)
                ? `Their Beacon still burns. Their works cannot be bombarded for another ${Math.max(1, Math.ceil(((hotAt ?? tick) - tick) / TICKS_PER_HOUR))}h.`
                : turnsAvailable < ACTION_TURNS.CLAN_BOMBARD_COST
                  ? `Not enough action turns. A bombardment costs ${ACTION_TURNS.CLAN_BOMBARD_COST}.`
                  : undefined;

        return (
          <div key={enemy.id} className="cbt-enemy">
            <div className="cbt-enemy-head">
              <span className="cbt-flag" aria-hidden>⚔</span>
              <Link href={`/clan/${enemy.id}`}>{enemy.name}</Link>
              <span className="cbt-record">
                {enemy.warRecord.wins}W · {enemy.warRecord.losses}L
              </span>
            </div>
            {shut && rows.length > 0 && <p className="cbt-empty">{shut}</p>}
            {rows.length === 0 ? (
              <p className="cbt-empty">No works standing to break.</p>
            ) : (
              <div className="cbt-structs">
                {rows.map((r) => {
                  const cracked = r.integ <= 0.5;
                  const pct = Math.round(r.integ * 100);
                  const fire = { name: "clanBombard", path, fields: { clanId: enemy.id, which: r.key, breakTruce: "1" } };
                  return (
                    <div key={r.key} className={`cbt-struct${cracked ? " is-cracked" : ""}`}>
                      <div className="cbt-struct-top">
                        <span className="cbt-struct-name">{r.label}</span>
                        <span className="cbt-struct-lvl">L{r.level}</span>
                      </div>
                      <div className="cbt-bar" title={`${pct}% health`}>
                        <span className="cbt-bar-fill" style={{ width: `${pct}%` }} />
                        <span className="cbt-bar-label">{pct}%</span>
                      </div>
                      <p className="cbt-struct-note">{r.note}</p>
                      {cracked ? (
                        <span className="cbt-floored">cracked to its floor</span>
                      ) : stage === "soft" && !shut ? (
                        <ConfirmDialog
                          label="⚠ Bombard and break the truce"
                          buttonClassName="btn btn-no cbt-fire"
                          title="🗡 This breaks the truce"
                          settledKey={`${stage}:${pct}`}
                          cmd={fire}
                          confirmLabel="Fire anyway"
                          cancelLabel="Keep the truce"
                        >
                          <p className="cdlg-lede">
                            A truce stands between your clan and <b>{enemy.name}</b>. Bombarding their{" "}
                            <b>{r.label}</b> ends it.
                          </p>
                          <div className="cdlg-note cdlg-note-bad">
                            The war resumes at once. Your clan is marked untrustworthy and loses its Beacon
                            grace, and you are marked {TRUST.MEMBER_POINTS_PER_BREAK} times over. Every mark is {Math.round(TRUST.TAX_PER_POINT * 100)}% more lost on whatever you
                            are sent, for the rest of the era.
                          </div>
                        </ConfirmDialog>
                      ) : (
                        <CmdForm name="clanBombard" path={path}>
                          <input type="hidden" name="clanId" value={enemy.id} />
                          <input type="hidden" name="which" value={r.key} />
                          <ReqTip
                            heading={`Bombard ${enemy.name}'s ${r.label}`}
                            body={`Fire your crewed trebuchets at this work, cracking its health toward the ${Math.round(BUILDING_INTEGRITY_FLOOR * 100)}% floor (now ${pct}%). A clan work has ${CLAN_BUILDING_HEALTH_MULTIPLE} times the health of a ruler's building of its level, so it takes many engines or many members. Any member of your clan may fire.`}
                            rows={[{ icon: <span className="costtip-ico">⏳</span>, label: "Action turns", need: ACTION_TURNS.CLAN_BOMBARD_COST, have: turnsAvailable }]}
                            note={`Needs at least one crewed trebuchet. Each bombardment hands their clan ${CLAN_REVENGES_PER_BOMBARD} revenges for ${REVENGE_WINDOW_HOURS} hours, to be delivered by any of their members on any of yours.`}
                            disabledReason={shut}
                          >
                            <Btn className={shut ? "btn btn-no cbt-fire" : "btn cbt-fire"} disabled={Boolean(shut)}>
                              🎯 Bombard ({ACTION_TURNS.CLAN_BOMBARD_COST} turns)
                            </Btn>
                          </ReqTip>
                        </CmdForm>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
