// Orders and requests on the clan's Hall (spec/ai_bots.md, "Clan orders").
//
// Leadership gives structured orders; every member sees the ones that concern
// them and answers those addressed to them. Any member may post a request.
// Humans and AI rulers use the same orders: an AI ruler reads them in its
// briefing at its next login, which is why they are structured and not chat.

import Link from "next/link";
import { Btn } from "@/components/Btn";
import { ClanOrderForm, type OrderOption, type OrderTargetGroup } from "@/components/ClanOrderForm";
import { CmdForm } from "@/components/CmdForm";
import { Panel } from "@/components/Panel";
import { CLAN_ORDERS } from "@/lib/constants";
import {
  answersText,
  askText,
  expiryLabel,
  mayAnswerOrder,
  openAsks,
  orderText,
  ordersToShow,
} from "@/lib/clanOrders";
import { isLeadership, ticksAgo, type Clan } from "@/lib/engine";
import { ladderScores, listedPlayers } from "@/lib/server/ladder";
import type { World } from "@/lib/server/store";

const ANSWERS = [
  { value: "accepted", label: "Accept" },
  { value: "declined", label: "Decline" },
  { value: "done", label: "Done" },
] as const;

/** A member may hold this many requests open at once (the server's rule). */
const OPEN_ASKS_EACH = () => CLAN_ORDERS.OPEN_ASKS_EACH;

export function ClanOrders({
  world,
  clan,
  viewerId,
  path = "/clan",
}: {
  world: World;
  clan: Clan;
  viewerId: string;
  path?: string;
}) {
  const tick = world.meta.tickNumber;
  const leadership = isLeadership(clan, viewerId);
  const nameOf = (id: string) => world.players[id]?.name ?? "a departed ruler";
  const optionLabel = (id: string) => `${nameOf(id)}${world.players[id]?.isAgent ? " (AI)" : ""}`;

  const orders = ordersToShow(clan.orders, viewerId, leadership, tick);
  const standing = orders.filter((o) => o.expiresAtTick > tick).length;
  const asks = openAsks(clan.asks, tick);
  const myOpenAsks = asks.filter((a) => a.byId === viewerId).length;

  const members: OrderOption[] = clan.members
    .filter((id) => id !== viewerId && world.players[id])
    .map((id) => ({ id, label: optionLabel(id) }));

  // Who may be named as a target: the clans we are at war with first, then
  // everyone else on the ladder, strongest first. Never one of our own.
  const scores = ladderScores(world);
  const outsiders = listedPlayers(world)
    .filter((t) => !clan.members.includes(t.id))
    .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
  const enemyClanIds = clan.wars.map((w) => w.clanId);
  const targets: OrderTargetGroup[] = [
    ...enemyClanIds.map((id) => ({
      label: `At war: ${world.clans[id]?.name ?? "an enemy clan"}`,
      options: outsiders.filter((t) => t.clanId === id).map((t) => ({ id: t.id, label: optionLabel(t.id) })),
    })),
    {
      label: enemyClanIds.length > 0 ? "Other rulers" : "Rulers",
      options: outsiders
        .filter((t) => !t.clanId || !enemyClanIds.includes(t.clanId))
        .map((t) => ({ id: t.id, label: optionLabel(t.id) })),
    },
  ];

  const who = (id: string) => {
    const r = world.players[id];
    if (!r) return <>a departed ruler</>;
    return (
      <>
        <Link href={`/empire/${r.id}`}>{r.name}</Link>
        {r.isAgent && <span className="ai-badge" title="An AI ruler">AI</span>}
        {r.id === viewerId && " (you)"}
      </>
    );
  };
  const soft = { color: "var(--ink-soft)", fontSize: 13.5 } as const;

  return (
    <Panel
      title="Orders and requests"
      info={`An order says who it is for, what to do and until when. Members answer accepted, declined or done, so the leadership can see who is in. An order stands for ${CLAN_ORDERS.ORDER_DEFAULT_DAYS} day${CLAN_ORDERS.ORDER_DEFAULT_DAYS === 1 ? "" : "s"} unless it is timed further ahead, and ${CLAN_ORDERS.ORDER_MAX_DAYS} days at most. Only the Leader, Vice-Leader and Officers give or withdraw orders. Any member may post up to ${CLAN_ORDERS.OPEN_ASKS_EACH} requests.`}
      guide="/guide#ai-rulers"
    >
      <p className="panel-lede">
        AI rulers in the clan read these orders at their next login and act on them.
      </p>

      <h4 className="clan-gate-head">Orders ({standing} standing)</h4>
      {leadership ? (
        <ClanOrderForm mode="order" path={path} tick={tick} members={members} targets={targets} />
      ) : (
        <p className="panel-lede">
          Only the Leader, Vice-Leader and Officers give orders. You see the ones addressed to you or to
          everyone.
        </p>
      )}
      {orders.length === 0 ? (
        <p className="panel-lede" style={{ marginTop: 8 }}>
          {leadership ? "No orders yet." : "No orders concern you."}
        </p>
      ) : (
        <table className="tbl" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>Order</th>
              <th>From</th>
              <th>To</th>
              <th>Expires</th>
              <th>Answers</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const expired = o.expiresAtTick <= tick;
              const mine = o.answers?.[viewerId];
              return (
                <tr key={o.id} style={expired ? { color: "var(--ink-soft)" } : undefined}>
                  <td>
                    <b>{orderText(o, nameOf, tick)}</b>
                    {o.text && <div className="comms-body" style={soft}>{o.text}</div>}
                  </td>
                  <td>
                    {who(o.byId)}
                    <div style={soft}>{ticksAgo(o.issuedAtTick, tick)}</div>
                  </td>
                  <td>{o.toId === "all" ? "Everyone" : who(o.toId)}</td>
                  <td>{expiryLabel(o.expiresAtTick, tick)}</td>
                  <td style={soft}>{answersText(o, nameOf)}</td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                      {mayAnswerOrder(o, viewerId, tick) &&
                        ANSWERS.filter((a) => a.value !== mine).map((a) => (
                          <CmdForm key={a.value} name="clanOrderAnswer" path={path}>
                            <input type="hidden" name="orderId" value={o.id} />
                            <input type="hidden" name="answer" value={a.value} />
                            <Btn className="btn btn-mini" title={`Answer this order: ${a.value}`}>
                              {a.label}
                            </Btn>
                          </CmdForm>
                        ))}
                      {leadership && (
                        <CmdForm name="clanOrderCancel" path={path}>
                          <input type="hidden" name="orderId" value={o.id} />
                          <Btn className="btn btn-mini btn-kick" title="Withdraw this order. It is removed for everyone.">
                            Withdraw
                          </Btn>
                        </CmdForm>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <h4 className="clan-gate-head" style={{ marginTop: 14 }}>Requests ({asks.length} open)</h4>
      {myOpenAsks >= OPEN_ASKS_EACH() ? (
        <p className="panel-lede">You have {OPEN_ASKS_EACH()} requests open. Close one to post another.</p>
      ) : (
        <ClanOrderForm mode="ask" path={path} tick={tick} targets={targets} />
      )}
      {asks.length === 0 ? (
        <p className="panel-lede" style={{ marginTop: 8 }}>No open requests.</p>
      ) : (
        <table className="tbl" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>Request</th>
              <th>From</th>
              <th>Expires</th>
              <th>Answered by</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {asks.map((a) => {
              const own = a.byId === viewerId;
              const answered = a.answeredBy ?? [];
              return (
                <tr key={a.id}>
                  <td>
                    <b>{askText(a, nameOf)}</b>
                    {a.text && <div className="comms-body" style={soft}>{a.text}</div>}
                  </td>
                  <td>
                    {who(a.byId)}
                    <div style={soft}>{ticksAgo(a.askedAtTick, tick)}</div>
                  </td>
                  <td>{expiryLabel(a.expiresAtTick, tick)}</td>
                  <td style={soft}>{answered.length === 0 ? "Nobody yet" : answered.map(nameOf).join(", ")}</td>
                  <td>
                    {own ? (
                      <CmdForm name="clanAskAnswer" path={path}>
                        <input type="hidden" name="askId" value={a.id} />
                        <Btn className="btn btn-mini" title="Close your request. It is removed from the list.">
                          Close
                        </Btn>
                      </CmdForm>
                    ) : answered.includes(viewerId) ? (
                      <span style={soft}>You answered</span>
                    ) : (
                      <CmdForm name="clanAskAnswer" path={path}>
                        <input type="hidden" name="askId" value={a.id} />
                        <Btn className="btn btn-mini" title="Record that you have seen to this request. It stays open until its owner closes it.">
                          Mark answered
                        </Btn>
                      </CmdForm>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
