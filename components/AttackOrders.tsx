import { RankedOrder } from "@/components/RankedOrder";
import { StandingOrder } from "@/components/StandingOrder";
import {
  ARCHER_ORDERS,
  BOMBARD_INTENSITY,
  BOMBARD_ORDER,
  ranked,
  SIEGE_ACCURACY,
  SIEGE_FIRE,
  TOWN_AIMS,
  TREBUCHET_ORDER,
  TREBUCHET_TARGETS,
} from "@/lib/constants";
import { MAX_FIELD_LEVEL } from "@/lib/constants/research";
import type { Player } from "@/lib/engine";
import { researchLevel } from "@/lib/engine";

const pct = (n: number) => Math.round(n * 100);

/**
 * The besieger's standing orders — two lists for the trebuchets (a castle
 * attack or revenge, and a bombardment), where a bombardment leans in the
 * town, and what the archers do if the garrison sallies. Shown on /strategy,
 * which splits them over two tabs: `siege` is the three orders for the
 * engines, `field` is the one for the men standing beside them.
 */
export function AttackOrders({ p, path, part }: { p: Player; path: string; part?: "siege" | "field" }) {
  const siege = part !== "field";
  const field = part !== "siege";
  const at = (band: { from: number; to: number }) =>
    pct(band.from + (band.to - band.from) * (researchLevel(p, "siegecraft") / MAX_FIELD_LEVEL));
  const accuracy = (
    <>
      At your Siegecraft, <b>{at(SIEGE_ACCURACY.siege)}%</b> of what is aimed at the Battlements
      lands and <b>{at(SIEGE_ACCURACY.walls)}%</b> of what is aimed at the wall. Of the stones
      that miss the Battlements, {pct(SIEGE_FIRE.MISS_ONTO_WALL)}% strike the wall beneath them.
    </>
  );
  return (
    <>
      {siege && (<>
      <RankedOrder
        icon="🎯"
        title="Trebuchets — in a castle attack or a revenge"
        why={
          <>
            Your trebuchets work down this list. Each target takes fire until it is wrecked,
            and what is left goes to the next. Anything you rank below the wall is left to
            shoot at you. {accuracy}
          </>
        }
        command="setTrebuchetOrder"
        path={path}
        current={ranked(p.army.trebuchetOrder, TREBUCHET_ORDER)}
        standard={TREBUCHET_ORDER}
        items={TREBUCHET_TARGETS}
      />
      <RankedOrder
        icon="💥"
        title="Trebuchets — in a bombardment"
        why={
          <>
            The same list, with one difference: the wall is only shot down to the breach, and
            everything left after that burns the town. So whatever you rank below the wall is
            never shot at. Springalds and Hoardings do nothing in a bombardment — hit them only
            to prepare a castle attack.
          </>
        }
        command="setBombardOrder"
        path={path}
        current={ranked(p.army.bombardOrder, BOMBARD_ORDER)}
        standard={BOMBARD_ORDER}
        items={{
          ...TREBUCHET_TARGETS,
          wall: { name: "The wall, then the town", does: "Breach the wall; everything left burns the buildings behind it." },
        }}
      />
      <StandingOrder
        icon="🏘"
        title="In the town — what a bombardment looks for"
        why={
          <>
            A bombardment has {BOMBARD_INTENSITY} aiming points in the town. With an
            aim, each one finds the kind you chose <b>{at(SIEGE_ACCURACY.buildings)}%</b> of the
            time — your accuracy against buildings, which only Siegecraft raises — and otherwise
            falls at random.
          </>
        }
        command="setTownAim"
        field="aim"
        path={path}
        current={p.army.townAim ?? "random"}
        options={TOWN_AIMS}
      />
      </>)}
      {field && (
      <StandingOrder
        icon="🏹"
        title="If they sally — what your archers do"
        why={
          <>
            Riders who break through to your engines fall on the people standing there. Archers
            who stand take blows that would otherwise kill your engineers.
          </>
        }
        command="setArcherOrder"
        field="order"
        path={path}
        current={p.army.archerOrder ?? "stand"}
        options={ARCHER_ORDERS}
      />
      )}
    </>
  );
}
