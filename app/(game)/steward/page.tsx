import { LearnLink } from "@/components/LearnLink";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { Flash } from "@/components/Flash";
import { Panel } from "@/components/Panel";
import { Art } from "@/components/Art";
import { BuildingArt } from "@/components/BuildingArt";
import { StewardOrderForm } from "@/components/StewardOrderForm";
import {
  CIVILIAN_BUILDINGS,
  MILITARY_BUILDINGS,
  RESEARCH_FIELDS,
  STEWARD_QUEUE_CAP,
  WORK_QUEUE_CAP,
} from "@/lib/constants";
import type { BuildingMeta } from "@/lib/constants/buildings";
import {
  conditionMet,
  level,
  researchLevel,
  type OrderAction,
  type OrderCondition,
} from "@/lib/engine";
import { getGame } from "@/lib/server/session";
import { fmt } from "@/lib/format";

export const metadata = { title: "Steward" };

export const dynamic = "force-dynamic";

const ALL_BUILDINGS: BuildingMeta[] = [
  ...CIVILIAN_BUILDINGS,
  { id: "hearthstead", name: "Hearthstead", desc: "" } as BuildingMeta,
  ...MILITARY_BUILDINGS,
];

const buildingName = (id: string) => ALL_BUILDINGS.find((b) => b.id === id)?.name ?? id;
const fieldName = (id: string) => RESEARCH_FIELDS.find((f) => f.id === id)?.name ?? id;

const TROOP_PLURAL: Record<string, string> = { footman: "footmen", archer: "archers", cavalry: "cavalry" };

/** A standing order in the words the form reads it back in. */
function describeOrder(c: OrderCondition, a: OrderAction): string {
  const once =
    c.kind === "gold" ? `your gold reaches ${fmt(c.amount)}`
    : c.kind === "resource" ? `your ${c.resource} reaches ${fmt(c.amount)}`
    : c.kind === "building" ? `${buildingName(c.building)} reaches level ${c.level}`
    : `${fieldName(c.field)} reaches level ${c.level}`;
  const then =
    a.kind === "trainTroops" ? `train ${fmt(a.count)} ${a.tier} ${TROOP_PLURAL[a.type] ?? a.type}`
    : a.kind === "trainSpies" ? `train ${fmt(a.count)} spies`
    : a.kind === "trainScouts" ? `train ${fmt(a.count)} scouts`
    : a.kind === "trainEngineers" ? `train ${fmt(a.count)} siege engineers`
    : a.kind === "build" ? `raise ${buildingName(a.building)} one level`
    : `set the tax to ${Math.round(a.rate * 100)}%`;
  const how = a.kind.startsWith("train") ? ", a batch at a time as gold and beds allow, until all are trained" : ", once";
  return `Once ${once}, the Steward will ${then}${how}.`;
}

/** The picture of what an order will do. */
function OrderArt({ a, race }: { a: OrderAction; race: string }) {
  const size = 44;
  switch (a.kind) {
    case "trainTroops": return <Art path={`units/${a.type}`} race={race} size={size} title={a.type} />;
    case "trainEngineers": return <Art path="units/engineer" race={race} size={size} title="Siege engineers" />;
    case "trainSpies": return <Art path="units/spy" race={race} size={size} title="Spies" />;
    case "trainScouts": return <Art path="units/scout" race={race} size={size} title="Scouts" />;
    case "build": return <BuildingArt id={a.building} level={1} size={size} title={buildingName(a.building)} />;
    case "setTax": return <Art path="resources/gold" size={size} title="Tax" />;
  }
}

/** How far a training order has got. */
function progress(a: OrderAction): string | null {
  if (!("remaining" in a)) return null;
  const done = a.count - a.remaining;
  return done > 0 ? `${fmt(done)} of ${fmt(a.count)} trained` : null;
}

function QueueCancel({ name, index, path }: { name: string; index: number; path: string }) {
  return (
    <CmdForm name={name} path={path}>
      <input type="hidden" name="index" value={index} />
      <ReqTip heading="Remove from queue" body="Drop this entry from the Steward's queue — it won't be built or studied, and later entries move up.">
        <Btn className="btn btn-mini btn-recall sof-remove" aria-label="Remove from queue">✕ Remove</Btn>
      </ReqTip>
    </CmdForm>
  );
}

export default async function StewardPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const { err, ok } = await searchParams;
  const { player: p } = await getGame();

  if (!p.premium) {
    return (
      <>
        <LearnLink href="/guide#charter">What the Charter buys</LearnLink>
        <Flash err={err} ok={ok} />
        <Panel title="👑 The Royal Charter — a locked chamber">
          <p style={{ fontSize: 14.5 }}>
            An empty desk gathers dust. The Steward — the automation you unlock with the{" "}
            <a href="/account/premium">Royal Charter (premium)</a> — serves only empires that hold it: build
            queues, research queues, and standing orders like{" "}
            <i>“once the Drill Yard is built, train 1,000 light footmen.”</i>
          </p>
        </Panel>
      </>
    );
  }

  const bq = p.buildQueue ?? [];
  const rq = p.researchQueue ?? [];
  const orders = p.standingOrders ?? [];

  return (
    <>
      <LearnLink href="/guide#charter">What the Steward does</LearnLink>
      <Flash err={err} ok={ok} />
      <Panel title="👑 The Royal Charter — the Steward at work">
        <p style={{ fontSize: 14.5 }}>
          Your Royal Charter (premium) is sealed for this age. Its <b>Steward</b> works every turn:
          he raises queued buildings as soon as the treasury allows, keeps the scholars on course,
          and executes standing orders the moment their conditions are met. Queue buildings from the{" "}
          <a href="/buildings">Buildings</a> page and research from <a href="/research">the
          Collegium</a>.
        </p>
      </Panel>

      {/* Both queues are now shown and managed where the work is CHOSEN too —
          Buildings and the Collegium each carry the same list beside the thing
          you would queue. These stay because this page answers a different
          question ("what is the Steward doing", both queues plus the standing
          orders, in one place); they are the same underlying list, so a removal
          here and a removal there are the same command. */}
      <div className="panel-row">
        <Panel title={`Build queue — ${bq.length}/${WORK_QUEUE_CAP}`}>
          {bq.length === 0 ? (
            <p style={{ fontSize: 14.5, fontStyle: "italic" }}>Nothing queued.</p>
          ) : (
            <table className="tbl">
              <tbody>
                {bq.map((id, i) => {
                  const target = level(p, id) + 1 + bq.slice(0, i).filter((b) => b === id).length;
                  return (
                    <tr key={`${id}-${i}`}>
                      <td>{i + 1}.</td>
                      <td className="sq-art"><BuildingArt id={id} level={target} size={40} title={buildingName(id)} /></td>
                      <td><b>{buildingName(id)}</b> → level {target}</td>
                      <td><QueueCancel name="queueBuildCancel" index={i} path="/steward" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title={`Research queue — ${rq.length}/${WORK_QUEUE_CAP}`}>
          {rq.length === 0 ? (
            <p style={{ fontSize: 14.5, fontStyle: "italic" }}>No course of study charted.</p>
          ) : (
            <table className="tbl">
              <tbody>
                {rq.map((e, i) => (
                  <tr key={`${e.field}-${e.toLevel}`}>
                    <td>{i + 1}.</td>
                    <td className="sq-art"><Art path={`research/${e.field}`} size={40} title={fieldName(e.field)} /></td>
                    <td>
                      <b>{fieldName(e.field)}</b> → level {e.toLevel}
                      {researchLevel(p, e.field) >= e.toLevel && " (reached)"}
                    </td>
                    <td><QueueCancel name="queueResearchCancel" index={i} path="/steward" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <Panel title={`Standing orders — ${orders.length}/${STEWARD_QUEUE_CAP}`}>
        {orders.length === 0 ? (
          <p style={{ fontSize: 14.5, fontStyle: "italic" }}>
            No standing orders yet. An order is “once this happens, do that” — the Steward checks it
            every turn and acts the moment it comes true. Pick a ready-made one below to start.
          </p>
        ) : (
          <ul className="sof-list">
            {orders.map((o) => (
              <li key={o.id} className="sof-item">
                <OrderArt a={o.then} race={p.race} />
                <div className="sof-item-text">
                  <span>📜 {describeOrder(o.when, o.then)}</span>
                  {(progress(o.then) || conditionMet(p, o.when)) && (
                    <span className="sof-status">
                      {[progress(o.then), conditionMet(p, o.when) ? "condition met — under way" : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
                <CmdForm name="orderRemove" path="/steward">
                  <input type="hidden" name="orderId" value={o.id} />
                  <Btn className="btn btn-mini btn-recall sof-remove" aria-label="Remove this standing order" title="The Steward stops watching for this and never acts on it.">
                    ✕ Remove
                  </Btn>
                </CmdForm>
              </li>
            ))}
          </ul>
        )}

        <h3 style={{ margin: "14px 0 6px" }}>New standing order</h3>
        <StewardOrderForm
          buildings={ALL_BUILDINGS.map((b) => ({ id: b.id, name: b.name }))}
          fields={RESEARCH_FIELDS.map((f) => ({ id: f.id, name: f.name }))}
          full={orders.length >= STEWARD_QUEUE_CAP}
          examples={[
            { label: "Rich? Raise an army", draft: { whenKind: "gold", whenAmount: 50_000, thenKind: "trainTroops", thenCount: 100, thenType: "footman", thenTier: "light" } },
            { label: "Drill Yard up → archers", draft: { whenKind: "building", whenBuilding: "drill_yard", whenLevel: 1, thenKind: "trainTroops", thenCount: 50, thenType: "archer", thenTier: "light" } },
            { label: "Wood piling up → build", draft: { whenKind: "resource", whenResource: "wood", whenAmount: 20_000, thenKind: "build", thenBuilding: "sawyers_mill" } },
            { label: "Treasury full → lower tax", draft: { whenKind: "gold", whenAmount: 200_000, thenKind: "setTax", thenRatePct: 30 } },
          ]}
        />
      </Panel>
    </>
  );
}
