// AI rulers, from the operator's side: found one, list them, retire one
// (spec/auth.md §5, spec/ai_bots.md).
//
// An operator key belongs to a bot server. It cannot play; it can only found
// empires for its own bots, see which of them stand in this age, and retire
// them. Each bot is an ACCOUNT of kind `agent`, and persists across ages: the
// same `botId` founds a fresh empire in each new era with the same key.

import { randomUUID } from "node:crypto";
import { BOT_PLAN, RACES } from "@/lib/constants";
import type { Race } from "@/lib/constants/races";
import { createAccount, deleteAccount, findAccount, listAccounts } from "./accounts";
import { findKey, listKeysForAccount, mintKey, revokeKey } from "./apiKeys";
import { findOperator, type Operator } from "./operators";
import { runCommand } from "./pipeline";
import type { World } from "./store";

/** How many AI rulers and bot clans an age opens with, unless the admin says otherwise. */
export const DEFAULT_BOT_PLAN = BOT_PLAN;

export interface BotPlan {
  bots: number;
  botClans: number;
  botClanSize: number;
}

export function botPlan(world: World): BotPlan {
  return { ...DEFAULT_BOT_PLAN, ...(world.meta.botPlan ?? {}) };
}

/** The live operator behind a presented key, or null. */
export async function operatorFor(secret: string): Promise<Operator | null> {
  const key = await findKey(secret);
  if (!key || key.kind !== "operator" || !key.operatorId) return null;
  const op = await findOperator(key.operatorId);
  return op && !op.revokedAt ? op : null;
}

export async function botAccountsOf(operatorId: string) {
  return (await listAccounts()).filter((a) => a.kind === "agent" && a.operatorId === operatorId);
}

export type FoundResult =
  | { ok: true; botId: string; playerId: string; agentToken: string | null; name: string; race: Race }
  | { ok: false; status: number; error: string };

/**
 * Found a bot's empire in the current age.
 *
 * With no `botId` this makes a new bot: an agent account, a key (returned
 * once) and its empire. With a `botId` it founds this age's empire for a bot
 * that already exists and returns no key, because the bot server already holds
 * it — unless `rotate` asks for a fresh one, which revokes the old.
 */
export async function foundAgent(
  op: Operator,
  world: World,
  body: { name?: string; race?: string; botId?: string; spokenFor?: string; rotate?: boolean },
): Promise<FoundResult> {
  const name = String(body.name ?? "").trim().slice(0, 30);
  const race = String(body.race ?? "human") as Race;
  if (name.length < 2) return { ok: false, status: 400, error: "Name the empire (2+ letters)." };
  if (!(race in RACES)) {
    return { ok: false, status: 400, error: `Unknown race. Choose one of: ${Object.keys(RACES).join(", ")}.` };
  }

  // Nothing to found into: refuse before an account is made for nothing.
  if (world.meta.betweenAges) return { ok: false, status: 409, error: "No age is open. The next one has not begun." };

  let botId = String(body.botId ?? "");
  let agentToken: string | null = null;
  let madeAccount = false;
  if (botId) {
    const account = await findAccount(botId);
    if (!account || account.kind !== "agent" || account.operatorId !== op.id) {
      return { ok: false, status: 404, error: "No such bot under this operator." };
    }
    const standing = Object.values(world.players).find((p) => p.accountId === botId);
    if (standing) {
      return { ok: false, status: 409, error: `That bot already rules ${standing.name} this age.` };
    }
  } else {
    const mine = await botAccountsOf(op.id);
    if (mine.length >= op.botCap) {
      return { ok: false, status: 403, error: `This operator may run at most ${op.botCap} bots.` };
    }
    botId = (await createAccount({ kind: "agent", verified: true, operatorId: op.id })).id;
    madeAccount = true;
    body = { ...body, rotate: true };
  }

  const playerId = randomUUID();
  const r = await runCommand(playerId, "createEmpire", {
    name,
    race,
    accountId: botId,
    agent: true,
    spokenFor: String(body.spokenFor ?? ""),
  });
  if (!r.ok) {
    // A bot account made just now for an empire that did not stand is
    // removed, so it does not count against the operator's cap.
    if (madeAccount) await deleteAccount(botId).catch(() => {});
    return { ok: false, status: /taken|already rule/i.test(r.message ?? "") ? 409 : 400, error: r.message ?? "Could not found the empire." };
  }

  if (body.rotate) {
    for (const k of await listKeysForAccount(botId)) await revokeKey(k.id);
    agentToken = (await mintKey({ kind: "agent", accountId: botId, label: name })).secret;
  }
  return { ok: true, botId, playerId, agentToken, name, race };
}

/** Every bot of this operator, with the empire it holds in this age if any. */
export async function listAgents(op: Operator, world: World) {
  const accounts = await botAccountsOf(op.id);
  const byAccount = new Map(Object.values(world.players).filter((p) => p.accountId).map((p) => [p.accountId!, p]));
  return accounts.map((a) => {
    const p = byAccount.get(a.id);
    return {
      botId: a.id,
      createdAt: a.createdAt,
      empire: p
        ? {
            playerId: p.id,
            name: p.name,
            race: p.race,
            clanId: p.clanId ?? null,
            spokenFor: p.spokenFor ?? null,
            commands: p.agentWindow?.total ?? 0,
            lastSeenAtMs: p.lastSeenAtMs ?? null,
          }
        : null,
    };
  });
}

/**
 * Retire a bot: its key is revoked and its empire stands unmanned until the
 * age ends, a passive target like any other (spec/auth.md §5).
 */
export async function retireAgent(op: Operator, botId: string): Promise<boolean> {
  const account = await findAccount(botId);
  if (!account || account.kind !== "agent" || account.operatorId !== op.id) return false;
  for (const k of await listKeysForAccount(botId)) await revokeKey(k.id);
  return true;
}
