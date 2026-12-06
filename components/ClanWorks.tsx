// Clan works, explained. Four cards — Storage, Hall, Beacon, Wonder — each
// showing what it gives NOW, a health bar (with a repair when cracked), and
// what the NEXT level buys and costs. Read-only for outsiders; leadership gets
// Build/Repair buttons (editable). Shared by /clan/works and /clan/[id].

import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { DamagedArt } from "@/components/DamagedArt";
import { Info } from "@/components/Info";
import { ResIcon } from "@/components/ResIcon";
import {
  CLAN_BEACON,
  CLAN_BUILDING_INFO,
  CLAN_STORAGE,
  CLAN_WORK_MAX,
  CLAN_WORKS,
  HALL,
  WITHDRAW_MULTIPLE,
  WONDER_CLOCK_MIN_HEALTH,
  WONDER_DISCOUNT_PER_LEVEL,
  WONDER_REQUIRES_STORAGE,
  WONDER_RESEARCH_DISCOUNT_PER_LEVEL,
  beaconGraceHours,
  clanArtStage,
  clanStorageHolds,
  clanWorkCost,
  giftTaxAtWonder,
  wonderStorageNeed,
  withdrawTaxAtWonder,
  type ClanWork,
} from "@/lib/constants";
import {
  clanBuildFunding,
  clanRepairCost,
  worksLevel,
  type Clan,
  type ClanFunding,
  type Player,
} from "@/lib/engine";
import { fmt } from "@/lib/format";

/** The four resources a clan work is paid in, in the order they're quoted. */
const WORK_RES = ["gold", "wood", "stone", "ore"] as const;

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** What a given level grants, in one line. */
function effect(which: ClanWork, level: number): string {
  if (which === "storage") {
    return level <= 0
      ? "No shared pool yet"
      : `Holds ${fmt(clanStorageHolds(level, "wood"))} of each resource and ${fmt(clanStorageHolds(level, "gold"))} gold`;
  }
  if (which === "hall") {
    const h = HALL[level - 1];
    return `${h.memberCap} members · ${h.officers} Officer${h.officers === 1 ? "" : "s"} · members feel ${pct(h.taxPenaltyFelt)} of the tax penalty`;
  }
  if (which === "beacon") {
    // Level 0 still grants the base grace — the horns sound for everyone.
    const watch = CLAN_BEACON.WATCH_PER_LEVEL * level;
    return `${beaconGraceHours(level)}h of grace when war is declared on you${watch > 0 ? ` · members' watch +${pct(watch)}` : ""}`;
  }
  return level <= 0
    ? "No discount yet"
    : `−${pct(WONDER_DISCOUNT_PER_LEVEL * level)} war costs · −${pct(WONDER_RESEARCH_DISCOUNT_PER_LEVEL * level)} research · gift levy ${pct(giftTaxAtWonder(level))}`;
}

/**
 * What this work does for the PEOPLE IN THE CLAN, in plain points.
 *
 * `effect()` above answers "what is this level worth"; this answers "why would
 * a member care". Shown on the card and reused inside the ⓘ, so the two can
 * never drift apart.
 */
function benefits(which: ClanWork, level: number): string[] {
  if (which === "storage") {
    return [
      level > 0
        ? `A shared pool any member may draw on: ${fmt(clanStorageHolds(level, "wood"))} of each resource, ${fmt(clanStorageHolds(level, "gold"))} gold.`
        : "Opens the shared pool. Until it is raised the clan can hold nothing at all.",
      `Members may take up to ${WITHDRAW_MULTIPLE}× what they have given. Paying toward a work counts as giving.`,
      `It holds ${CLAN_STORAGE.DEEP_MULTIPLE}× as much from level ${CLAN_STORAGE.DEEP_FROM_LEVEL}, and always ${CLAN_STORAGE.GOLD_MULTIPLE}× as much gold as goods.`,
      `Pays for every other work first. Gates the Wonder: levels ${Object.values(WONDER_REQUIRES_STORAGE).join(" / ")} unlock Wonder ${Object.keys(WONDER_REQUIRES_STORAGE).join(" / ")}.`,
      "Cracked: it holds less. What is inside stays, but nothing more goes in.",
    ];
  }
  if (which === "hall") {
    const h = HALL[level - 1];
    return [
      `Holds ${h.memberCap} members, and seats ${h.officers} Officer${h.officers === 1 ? "" : "s"} beside the Leader and Vice.`,
      `Softens the production penalty of your own tax rate: members feel ${pct(h.taxPenaltyFelt)} of it.`,
      "Every member feels this the moment it is raised — no opt-in, no upkeep.",
      "Cracked: it shelters less tax. It still holds as many members.",
    ];
  }
  if (which === "beacon") {
    return [
      `After war is declared on you, blows against your members land at peacetime rates for ${beaconGraceHours(level)}h, and your works cannot be bombarded.`,
      level > 0
        ? `Every member's watch against scouts and spies is ${pct(CLAN_BEACON.WATCH_PER_LEVEL * level)} wider, on top of their own and past its ceiling.`
        : `Each level widens every member's watch against scouts and spies by ${pct(CLAN_BEACON.WATCH_PER_LEVEL)}.`,
      "The grace guards YOUR side only: burn higher than your enemy and you strike at war rates while they still cannot.",
      `Cracked: it adds fewer hours and less watch. The first ${CLAN_BEACON.BASE_GRACE_HOURS} hours are never lost.`,
    ];
  }
  return [
    level > 0
      ? `Every member pays ${pct(WONDER_DISCOUNT_PER_LEVEL * level)} less for mercenaries, troops and siege gear, and ${pct(WONDER_RESEARCH_DISCOUNT_PER_LEVEL * level)} less for research.`
      : "Not yet raised. No discount for anyone.",
    `Less is lost when goods move: ${pct(giftTaxAtWonder(level))} of a gift between members, ${pct(withdrawTaxAtWonder(level))} of a withdrawal.`,
    `Complete, it is the price of the clan victory clock, and must stand at ${pct(WONDER_CLOCK_MIN_HEALTH)} health to hold it.`,
    `Needs deep Storage first: levels ${Object.values(WONDER_REQUIRES_STORAGE).join(" / ")}.`,
    "Cracked: every one of these gives less.",
  ];
}

/** "500 gold, 250 wood" for one side of a funding split. */
function share(of: ClanFunding["own"]): string {
  return WORK_RES.filter((r) => of[r] > 0)
    .map((r) => `${fmt(of[r])} ${r}`)
    .join(", ");
}

/** What the builder must add from their own purse. */
const ownShare = (funding: ClanFunding): string => share(funding.own);

function Card({
  which,
  clan,
  editable,
  path,
  builder,
}: {
  which: ClanWork;
  clan: Clan;
  editable: boolean;
  path: string;
  builder?: Player;
}) {
  const info = CLAN_BUILDING_INFO[which];
  const level = worksLevel(clan, which);
  const integrity = clan.buildings.integrity[which] ?? 1;
  const maxed = level >= CLAN_WORK_MAX[which];
  const next = level + 1;
  const cost = maxed ? null : clanWorkCost(which, next);
  const cracked = integrity < 1 && level > 0;
  const repair = clanRepairCost(clan, which);
  const points = benefits(which, level);

  // Wonder gating on Storage depth.
  const reqStorage = which === "wonder" && !maxed ? wonderStorageNeed(next) : 0;
  const reqMet = which !== "wonder" || maxed || clan.buildings.storageLevel >= reqStorage;

  // Storage is spent first; the builder makes up the rest from their own purse.
  const funding = cost && builder ? clanBuildFunding(clan, builder, cost) : null;
  const mending = cracked && builder ? clanBuildFunding(clan, builder, repair) : null;
  const paying = (f: ClanFunding | null) =>
    f && ownShare(f)
      ? `Storage pays first. It falls short, so ${ownShare(f)} would come from YOUR OWN stores, loose goods before vaulted. That counts as a gift to the clan.`
      : "Paid from Clan Storage.";

  const buildDisabled = cracked
    ? "Cracked. Mend it to full before raising it higher."
    : !cost
      ? "Already at its zenith."
      : !reqMet
        ? `Requires Clan Storage L${reqStorage} first.`
        : funding && !funding.affordable
          ? "Storage and your own stores together can't cover this yet."
          : undefined;
  const repairDisabled = mending && !mending.affordable ? "Storage and your own stores together can't cover the repair yet." : undefined;

  return (
    <div className={`clanwork${cracked ? " is-cracked" : ""}`}>
      {/* The work itself — it grows through three forms as the pool builds it,
          and wears its bombardment damage once an enemy clan has worked it. */}
      <span className={`clanwork-art${level <= 0 ? " is-unbuilt" : ""}`}>
        <DamagedArt
          path={`clan/${which}/${clanArtStage(which, level)}`}
          integrity={level > 0 ? integrity : 1}
          size={188}
          title={level > 0 ? `${info.title} — level ${level}` : `${info.title} — not yet raised`}
        />
      </span>
      <div className="clanwork-head">
        <span className="clanwork-icon" aria-hidden>{info.icon}</span>
        <b className="clanwork-title">{info.title}</b>
        <span className="clanwork-meta">
          <span className="clanwork-lvl">
            Lv {level}
            <span className="clanwork-lvl-max"> / {CLAN_WORK_MAX[which]}</span>
          </span>
          <Info tip={info.tip} title={info.title} bullets={points} guide="/guide#clans" />
        </span>
      </div>

      {/* Two lines only: what this level gives, and (below) what the next
          would. The longer explanation lives in the ⓘ beside the level. */}
      <p className="clanwork-effect">
        <span className="clanwork-next-arrow">{level > 0 ? `Lv ${level}:` : "Now:"}</span> {effect(which, level)}
      </p>

      {level > 0 && (
        <div className="clanwork-integ" title={`${pct(integrity)} health`}>
          <span className={`clanwork-integ-fill${cracked ? " is-cracked" : ""}`} style={{ width: `${Math.round(integrity * 100)}%` }} />
          <span className="clanwork-integ-label">{cracked ? `cracked — ${pct(integrity)} health` : "whole"}</span>
        </div>
      )}

      {editable && cracked && (
        <CmdForm name="clanRepair" path={path}>
          <input type="hidden" name="which" value={which} />
          <ReqTip
            heading={`Repair the ${info.title}`}
            body="Mend it back to full health, restoring everything it gives."
            rows={[{ icon: <ResIcon kind="gold" size={16} />, label: "Gold", need: repair.gold, have: clan.storage.gold + (mending?.own.gold ?? 0) }]}
            note={`Plus ${fmt(repair.each)} each of wood, stone and ore. ${paying(mending)}`}
            disabledReason={repairDisabled}
          >
            <Btn className={repairDisabled ? "btn btn-no" : "btn btn-repair"} disabled={Boolean(repairDisabled)}>
              🔧 Repair ({fmt(repair.gold)}g + {fmt(repair.each)} each)
            </Btn>
          </ReqTip>
        </CmdForm>
      )}

      <div className="clanwork-next">
        {maxed ? (
          <span className="clanwork-zenith">✦ At its zenith</span>
        ) : (
          <>
            <div className="clanwork-next-effect">
              <span className="clanwork-next-arrow">→ Lv {next}:</span> {effect(which, next)}
            </div>
            <div className="clanwork-next-cost">
              {fmt(cost!.gold)}g{cost!.each > 0 && ` + ${fmt(cost!.each)} each`} · Storage first
              {which === "wonder" && !reqMet && <span className="clanwork-req"> · needs Storage L{reqStorage}</span>}
            </div>
            {funding && !funding.affordable ? (
              <div className="clanwork-topup">
                Storage and your own stores together are short by <b>{share(funding.short)}</b>.
              </div>
            ) : (
              funding &&
              ownShare(funding) && (
                <div className="clanwork-topup">
                  Storage falls short. You would add <b>{ownShare(funding)}</b> from your own stores.
                </div>
              )
            )}
            {editable && (
              <CmdForm name="clanBuild" path={path}>
                <input type="hidden" name="which" value={which} />
                <ReqTip
                  heading={`${info.title} → Lv ${next}`}
                  body={effect(which, next)}
                  rows={[{ icon: <ResIcon kind="gold" size={16} />, label: "Gold", need: cost!.gold, have: clan.storage.gold + (funding?.own.gold ?? 0) }]}
                  note={`${cost!.each > 0 ? `Plus ${fmt(cost!.each)} each of wood, stone and ore. ` : ""}${paying(funding)}${which === "wonder" ? ` Requires Clan Storage L${reqStorage}.` : ""}`}
                  disabledReason={buildDisabled}
                >
                  <Btn className={buildDisabled ? "btn btn-no" : "btn"} disabled={Boolean(buildDisabled)}>
                    Raise → Lv {next}
                  </Btn>
                </ReqTip>
              </CmdForm>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function ClanWorks({
  clan,
  editable = false,
  path = "/clan",
  builder,
}: {
  clan: Clan;
  editable?: boolean;
  path?: string;
  /** The viewer, when they may build — used to quote the Storage/own-purse split. */
  builder?: Player;
}) {
  return (
    <div className="clanworks">
      {CLAN_WORKS.map((which) => (
        <Card key={which} which={which} clan={clan} editable={editable} path={path} builder={builder} />
      ))}
    </div>
  );
}
