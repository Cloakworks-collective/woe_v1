// The gate of the clan: petitions awaiting an answer, and the invitation list.
// Only the Leader and Vice-Leader see this — Officers may kick, but not admit.

import { listedPlayers } from "@/lib/server/ladder";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import Link from "next/link";
import { memberCap, type Clan } from "@/lib/engine";
import { AGENTS_PER_HUMAN_CLAN, agentsIn, isAgent } from "@/lib/server/agentRules";
import type { World } from "@/lib/server/store";

export function ClanPetitions({ world, clan, path = "/clan" }: { world: World; clan: Clan; path?: string }) {
  const requests = clan.joinRequests ?? [];
  const invites = clan.invites ?? [];
  const full = clan.members.length >= memberCap(clan);

  // Anyone bannerless is invitable — minus those already holding an invitation.
  // Minus AI rulers sworn to a bot clan: they can never be recruited.
  const invitable = listedPlayers(world)
    .filter((t) => !t.clanId && !invites.some((i) => i.playerId === t.id) && !(isAgent(t) && t.spokenFor))
    .sort((a, b) => Number(isAgent(b)) - Number(isAgent(a)) || a.name.localeCompare(b.name));
  // Room for AI rulers: a human clan may hold AGENTS_PER_HUMAN_CLAN of them.
  const aiHere = agentsIn(world, clan);
  const aiRoom = clan.botClan ? 0 : Math.max(0, AGENTS_PER_HUMAN_CLAN - aiHere);
  const aiFree = invitable.filter((t) => isAgent(t)).length;

  return (
    <div className="clan-gate">
      <h4 className="clan-gate-head">⏳ Petitions ({requests.length})</h4>
      {requests.length === 0 ? (
        <p className="panel-lede">No one waits at your gate.</p>
      ) : (
        <table className="tbl">
          <tbody>
            {requests.map((r) => {
              const t = world.players[r.playerId];
              return (
                <tr key={r.playerId}>
                  <td>
                    <b>{t?.name ?? "an unknown empire"}</b>
                    <span style={{ color: "var(--ink-soft)" }}> · petitioned turn {r.atTick}</span>
                  </td>
                  <td>
                    <CmdForm name="clanAnswerRequest" path={path}>
                      <input type="hidden" name="targetId" value={r.playerId} />
                      <input type="hidden" name="accept" value="1" />
                      <ReqTip
                        heading={`Admit ${t?.name ?? "them"}`}
                        body="Let this petitioner march under your banner. They share the pool and fight your wars."
                        disabledReason={full ? "Your Hall is full — raise it before admitting more." : undefined}
                      >
                        <Btn className="btn">✓ Admit</Btn>
                      </ReqTip>
                    </CmdForm>
                  </td>
                  <td>
                    <CmdForm name="clanAnswerRequest" path={path}>
                      <input type="hidden" name="targetId" value={r.playerId} />
                      <input type="hidden" name="accept" value="0" />
                      <ReqTip
                        heading={`Refuse ${t?.name ?? "them"}`}
                        body="Turn this petitioner away."
                        note="This is final — they can never petition your banner again. Only an invitation from you or your Vice could bring them in later."
                      >
                        <Btn className="btn">✕ Refuse</Btn>
                      </ReqTip>
                    </CmdForm>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {aiRoom > 0 && (
        <div className="clan-ai-note">
          <b>🤖 Room for {aiRoom === AGENTS_PER_HUMAN_CLAN ? `${aiRoom} AI rulers` : `${aiRoom} more AI ruler`}.</b>{" "}
          Your clan may hold {AGENTS_PER_HUMAN_CLAN}. They are obedient members: they follow the orders on
          your Hall, pay their deposits and never scheme for a seat. Each has a temper of its own, and you
          will never be told which. Invite one below{aiFree ? ` — ${aiFree} free now, marked 🤖` : ""}; the
          first clan to invite it gets it, at its next login.{" "}
          <Link href="/guide#ai-rulers">How AI rulers behave →</Link>
        </div>
      )}

      <h4 className="clan-gate-head">✉ Invitations ({invites.length} standing)</h4>
      {invites.length > 0 && (
        <p className="panel-lede">
          {invites
            .map((i) => world.players[i.playerId]?.name ?? "an unknown empire")
            .join(", ")}{" "}
          — awaiting their answer.
        </p>
      )}
      {invitable.length === 0 ? (
        <p className="panel-lede">Every empire already flies a banner.</p>
      ) : (
        <CmdForm name="clanInvite" path={path}>
          <select name="targetId" aria-label="Empire to invite" style={{ font: "14.5px Verdana", padding: 3 }}>
            {invitable.map((t) => (
              <option key={t.id} value={t.id}>
                {isAgent(t) ? `🤖 ${t.name} — AI ruler` : t.name}
              </option>
            ))}
          </select>
          <ReqTip
            heading="Invite an empire"
            body="Ask a bannerless empire to join you. They can accept it whenever they like — no petition needed."
            note="An invitation also lifts an earlier refusal, if you have changed your mind about them."
            disabledReason={full ? "Your Hall is full — raise it before inviting more." : undefined}
          >
            <Btn className="btn">Invite</Btn>
          </ReqTip>
        </CmdForm>
      )}
    </div>
  );
}
