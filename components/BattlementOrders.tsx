import { RankedOrder } from "@/components/RankedOrder";
import { StandingOrder } from "@/components/StandingOrder";
import {
  CATAPULT_ORDERS,
  COUNTER_DUEL,
  FIRE_POT_ORDER,
  PARAPET,
  PARAPET_ORDER,
  ranked,
  WALL_STORES,
} from "@/lib/constants";
import type { Player } from "@/lib/engine";
import { rebuiltOnRules } from "../lib/constants/rules";

const pct = (n: number) => Math.round(n * 100);

/** The catapult presets, with the split each one means spelt out on its face. */
const CATAPULT_OPTIONS = rebuiltOnRules(() => (Object.fromEntries(
  (Object.keys(CATAPULT_ORDERS) as (keyof typeof CATAPULT_ORDERS)[]).map((k) => {
    const o = CATAPULT_ORDERS[k];
    return [k, { name: o.name, does: `${o.does} ${pct(o.trebuchets)}% trebuchets · ${pct(o.ballistae)}% ballistae · ${pct(o.siege_towers)}% towers.` }];
  }),
) as Record<keyof typeof CATAPULT_ORDERS, { name: string; does: string }>));

const POT_TARGETS = rebuiltOnRules(() => ({
  siege_towers: { name: "Siege towers", does: `${WALL_STORES.POTS_PER_ENGINE} pots burn one tower.` },
  rams: { name: "Rams", does: `${WALL_STORES.POTS_PER_ENGINE} pots burn one ram.` },
}));

const hands = (n: number) => `${n} ${n === 1 ? "soldier" : "soldiers"}`;
const PARAPET_JOBS = rebuiltOnRules(() => ({
  fire_pots: { name: "Fire Pots", does: `Burn siege towers and rams. ${hands(PARAPET.HANDS.fire_pots)} to a pot.` },
  boiling_oil: {
    name: "Boiling Oil",
    does: `Scalds the ram crews, up to ${pct(COUNTER_DUEL.OIL_SCALD_CAP)}%. ${hands(PARAPET.HANDS.boiling_oil)} to a cauldron.`,
  },
  forkpoles: { name: "Fork Poles", does: `Push ladders off the wall. ${hands(PARAPET.HANDS.forkpoles)} to a pole.` },
  rocks: { name: "Rocks", does: `Dropped on the ropes. ${hands(PARAPET.HANDS.rocks)} to a rock.` },
}));

/**
 * The garrison's three standing orders for the Battlements — where the Tower
 * Catapults aim, what the Fire Pots burn, and which job on the parapet gets
 * hands first. Shown on /strategy.
 */
export function BattlementOrders({ p, path }: { p: Player; path: string }) {
  return (
    <>
      <StandingOrder
        icon="🎯"
        title="Where the Tower Catapults aim"
        why={
          <>
            Their fire is shared across the besieger&rsquo;s trebuchets, ballistae and siege towers.
            When one of those is beaten or absent, its share goes to the others.
          </>
        }
        command="setCatapultOrder"
        field="order"
        path={path}
        current={p.army.catapultOrder ?? "duel"}
        options={CATAPULT_OPTIONS}
      />
      <RankedOrder
        icon="🔥"
        title="What the Fire Pots are thrown at"
        why={
          <>
            Pots go to the first target on the list; any left over go to the next. Every pot thrown
            is spent. You hold <b>{p.army.siegeCounters.fire_pots.toLocaleString("en-US")}</b>.
          </>
        }
        command="setFirePotOrder"
        path={path}
        current={ranked(p.army.firePotOrder, FIRE_POT_ORDER)}
        standard={FIRE_POT_ORDER}
        items={POT_TARGETS}
        hold={{
          command: "setFirePotsHeld",
          held: !!p.army.firePotsHeld,
          label: "Hold fire",
          does: "no pot is thrown until you clear this box.",
        }}
      />
      <RankedOrder
        icon="🧱"
        title="Which job on the parapet is manned first"
        why={
          <>
            These four are worked by your footmen and cavalry, who still fight afterwards. A thin
            garrison mans them from the top of this list down until it runs out of hands.
          </>
        }
        command="setParapetOrder"
        path={path}
        current={ranked(p.army.parapetOrder, PARAPET_ORDER)}
        standard={PARAPET_ORDER}
        items={PARAPET_JOBS}
      />
    </>
  );
}
