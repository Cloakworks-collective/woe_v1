import Link from "next/link";

import { AttackOrders } from "@/components/AttackOrders";
import { BattlementOrders } from "@/components/BattlementOrders";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { Flash } from "@/components/Flash";
import { LearnLink } from "@/components/LearnLink";
import { Panel } from "@/components/Panel";
import { StandingOrder } from "@/components/StandingOrder";
import { MERCENARIES, SALLY_ORDERS, SCOUT_ORDERS, SORTIE, SPYING } from "@/lib/constants";
import { troopTotal } from "@/lib/engine";
import { getGame } from "@/lib/server/session";

export const metadata = { title: "Strategy" };

export const dynamic = "force-dynamic";

/**
 * Strategy — every standing order in one place.
 *
 * These used to be printed twice: all of them at the foot of /troops, and the
 * engine half again on /siege. Those pages are for RAISING things; this one is
 * for deciding how they are used. One tab per situation, so a ruler preparing
 * a march reads the two attack tabs and one preparing for a siege reads the
 * other two.
 */
const TABS = [
  { key: "siege", label: "⚔ Attacking siege", blurb: "What your trebuchets shoot at when you march on a wall or bombard a town." },
  { key: "attacking", label: "🏹 While attacking", blurb: "What the men beside your engines do when the fight comes to them." },
  { key: "battlements", label: "🛡 Battlements", blurb: "How your wall's engines and stores are used when you are besieged." },
  { key: "defending", label: "🏰 While defending", blurb: "Whether your garrison rides out, what it goes for, and what your scouts guard." },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const fmt = (n: number) => n.toLocaleString("en-US");

export default async function StrategyPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string; tab?: string }>;
}) {
  const { err, ok, tab } = await searchParams;
  const { player: p } = await getGame();
  const active: TabKey = TABS.some((t) => t.key === tab) ? (tab as TabKey) : "siege";
  const path = `/strategy?tab=${active}`;
  const current = TABS.find((t) => t.key === active)!;

  return (
    <>
      <Flash err={err} ok={ok} />
      <LearnLink href="/guide#battle">Standing orders — how a battle is fought without you</LearnLink>

      <div className="tabs">
        {TABS.map((t) => (
          <Link scroll={false} key={t.key} href={`/strategy?tab=${t.key}`} className={t.key === active ? "on" : ""}>
            {t.label}
          </Link>
        ))}
      </div>

      <Panel
        title={`${current.label} — your standing orders`}
        info="Doctrine your captains follow without being asked, so a battle fought while you are asleep is still fought your way. Set them once and they hold until you change them."
        guide={active === "siege" || active === "attacking" ? "/guide#battle" : "/guide#defense"}
      >
        <p style={{ marginBottom: 14 }}>{current.blurb}</p>

        {active === "siege" && (
          <>
            <ul className="orders">
              <AttackOrders p={p} path={path} part="siege" />
            </ul>
            <p style={{ marginTop: 14 }}>
              The engines themselves are forged at the <Link href="/siege?tab=offense">Siege Works</Link>.
            </p>
          </>
        )}

        {active === "attacking" && (
          <ul className="orders">
            <AttackOrders p={p} path={path} part="field" />
          </ul>
        )}

        {active === "battlements" && (
          <>
            <ul className="orders">
              <BattlementOrders p={p} path={path} />
            </ul>
            <p style={{ marginTop: 14 }}>
              The catapults, pots and stores are stocked at the{" "}
              <Link href="/siege?tab=defense">Siege Works</Link>.
            </p>
          </>
        )}

        {active === "defending" && (
          <ul className="orders">
            <li className="order">
              <div className="order-head">
                <span className="order-name">🐎 When besieged</span>
                <span className={`order-state${p.army.sortieEnabled ? " is-on" : ""}`}>
                  {p.army.sortieEnabled ? "Ride out at the siege lines" : "Hold the wall"}
                </span>
              </div>
              <p className="order-why">
                Cavalry gain nothing from a parapet and everything from open ground, so this is a real
                choice of shape rather than a switch to leave on: a cavalry-heavy defender wants to ride
                out, a footman-heavy one almost certainly does not. Your footmen and cavalry ride
                together; you keep the wall&apos;s protection either way, but the attacker&apos;s
                screen draws off riders by the head before any reach their engines.
              </p>
              {/* THE GATES, live. The order used to sit enabled and silently
                  never fire — a player at 60 stamina or with a thin screen had
                  no way to see why their captains kept the gates shut. */}
              {p.army.sortieEnabled &&
                (() => {
                  const cap = Math.floor(
                    (troopTotal(p.army.footmen) + troopTotal(p.army.cavalry)) * MERCENARIES.CAP_RATIO,
                  );
                  const screenHave =
                    troopTotal(p.army.mercenaries.footmen) + troopTotal(p.army.mercenaries.cavalry);
                  const screenNeed = Math.ceil(cap * SORTIE.MIN_SCREEN);
                  const rested = p.army.stamina >= SORTIE.MIN_STAMINA;
                  const screened = cap <= 0 || screenHave >= screenNeed;
                  return (
                    <p className="order-why" style={{ marginTop: 4 }}>
                      Your captains only open the gates <b>rested and screened</b>:{" "}
                      <span style={{ color: rested ? "var(--pos)" : "var(--neg)", fontWeight: 700 }}>
                        {rested ? "✓" : "✗"} stamina {p.army.stamina} / {SORTIE.MIN_STAMINA}
                      </span>
                      {" · "}
                      <span style={{ color: screened ? "var(--pos)" : "var(--neg)", fontWeight: 700 }}>
                        {screened ? "✓" : "✗"} hired screen {screenHave} / {screenNeed}
                      </span>
                      {!rested || !screened ? " — until both hold, the order stands but nobody rides." : ""}
                    </p>
                  );
                })()}
              <CmdForm name="setSortie" path={path}>
                <input type="hidden" name="enabled" value={p.army.sortieEnabled ? "false" : "true"} />
                <Btn className="btn">{p.army.sortieEnabled ? "Hold the wall instead" : "Order the sortie"}</Btn>
              </CmdForm>
            </li>

            <StandingOrder
              icon="🗡"
              title="What the sally goes for"
              why={
                <>
                  Only riders who get past the besieger&rsquo;s cavalry and footmen reach the rear.
                  This says what they do there. Wrecked engines and dead engineers cripple the next
                  siege; dead archers thin the army itself.
                </>
              }
              command="setSallyOrder"
              field="order"
              path={path}
              current={p.army.sallyOrder ?? "both"}
              options={SALLY_ORDERS}
              held={p.army.sortieEnabled ? undefined : "Gates shut"}
            />
            <StandingOrder
              icon="👁"
              title="What your scouts guard"
              why={
                <>
                  Your {fmt(p.army.scouts + p.army.mercenaries.scouts)} scouts are always on watch:
                  they make enemy spies need larger parties and lose more people. A focus counts them
                  {SPYING.WATCH.FOCUS}× against the missions it names and {Math.round((1 - SPYING.WATCH.OFF_FOCUS) * 100)}% less against the rest. An enemy who
                  scouts your standing orders will see this one.{" "}
                  <Link href="/guide#shadows">How the watch works</Link>
                </>
              }
              command="setScoutOrder"
              field="order"
              path={path}
              current={p.army.scoutOrder ?? "balanced"}
              options={SCOUT_ORDERS}
            />
          </ul>
        )}
      </Panel>
    </>
  );
}
