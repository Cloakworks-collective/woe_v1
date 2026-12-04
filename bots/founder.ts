// FOUNDING — putting the age's bots on the map (spec/ai_bots.md, "How many
// bots, and where they stand").
//
// The admin sets how many AI rulers and bot clans an age holds; the game
// reports that plan to the operator key. This compares the plan with what
// stands and founds whatever is missing:
//
//   · a bot that already exists is founded again under its own id, so it
//     keeps its key, its character and its lessons across ages
//   · new bots are dealt a character (a third friendly, neutral, angry) and a
//     kind (playbook or guide agent)
//   · the first `botClans × botClanSize` are sworn to a bot clan and can be
//     recruited by nobody else; one in each clan is its founder and leader.
//     The rest are free agents: whoever invites one first gets it.

import { RACES } from "../lib/constants";
import { dealCharacters } from "./character";
import type { Store } from "./db";
import type { GameClient } from "./game/client";
import type { BotKind, BotRow } from "./types";

const FIRST = [
  "Ald", "Bryn", "Cael", "Dor", "Eld", "Fen", "Gar", "Hal", "Ith", "Jor", "Kel", "Lor", "Mar", "Nor", "Orm", "Per",
  "Quil", "Rhyd", "Sar", "Tor", "Ulf", "Val", "Wyn", "Yor", "Zan", "Ash", "Bel", "Cor", "Dun", "Esk",
];
const LAST = [
  "mere", "holt", "wick", "garde", "fell", "moor", "haven", "reach", "stead", "mark", "ford", "crest", "vale", "watch",
  "barrow", "thorn", "keep", "dale", "ridge", "march",
];
const CLAN_NAMES = ["The Iron Covenant", "The Ashen Court", "The Gilded Host", "The Pale Banner", "The Deep Wardens", "The Red Synod"];

/** A name no other empire in the list holds. */
export function freshName(taken: Set<string>, rng: () => number): string {
  for (let i = 0; i < 400; i++) {
    const name = `${FIRST[Math.floor(rng() * FIRST.length)]}${LAST[Math.floor(rng() * LAST.length)]}`;
    const tried = i < 200 ? name : `${name} ${Math.floor(rng() * 90 + 10)}`;
    if (!taken.has(tried.toLowerCase())) {
      taken.add(tried.toLowerCase());
      return tried;
    }
  }
  return `Realm ${Math.floor(rng() * 1e6)}`;
}

export const clanTag = (i: number): string => `botclan-${i + 1}`;
export const clanNameFor = (tag: string): string => CLAN_NAMES[(Number(tag.split("-")[1]) - 1) % CLAN_NAMES.length];

export interface FoundOptions {
  /** The share of new bots that are guide agents (type B). The rest are playbook agents. */
  guideShare: number;
  rng: () => number;
  now(): number;
}

export interface FoundReport {
  founded: number;
  refounded: number;
  failed: string[];
}

/**
 * Bring the world up to the plan. Safe to call as often as you like: it founds
 * only what is missing.
 */
export async function foundMissing(game: GameClient, db: Store, opts: FoundOptions): Promise<FoundReport> {
  const view = await game.operatorView();
  const report: FoundReport = { founded: 0, refounded: 0, failed: [] };
  if (view.winner) return report; // the age is over; wait for the next

  const standing = new Map(view.bots.filter((x) => x.empire).map((x) => [x.botId, x.empire!]));
  const races = Object.keys(RACES);
  const taken = new Set<string>([...standing.values()].map((e) => e.name.toLowerCase()));
  const known = db.bots().filter((x) => !x.retired);

  // Bots we already run, with no empire in this age: found them again.
  for (const bot of known) {
    const empire = standing.get(bot.botId);
    if (empire) {
      if (bot.playerId !== empire.playerId || bot.eraNumber !== view.eraNumber) {
        bot.playerId = empire.playerId;
        bot.eraNumber = view.eraNumber;
        db.saveBot(bot);
      }
      continue;
    }
    if (bot.eraNumber !== view.eraNumber) db.clearEra(bot.botId); // playbook 79: the plan and ledger do not carry over
    let name = bot.name;
    let r = await game.found({ name, race: bot.race, botId: bot.botId, spokenFor: bot.spokenFor ?? undefined });
    if (!r.ok && /taken/i.test(r.error)) {
      name = freshName(taken, opts.rng);
      r = await game.found({ name, race: bot.race, botId: bot.botId, spokenFor: bot.spokenFor ?? undefined });
    }
    if (!r.ok) {
      report.failed.push(`${bot.name}: ${r.error}`);
      continue;
    }
    taken.add(name.toLowerCase());
    Object.assign(bot, { name, playerId: r.playerId, eraNumber: r.eraNumber, lastTick: -1, nextLoginMs: opts.now() + opts.rng() * 20 * 60_000 });
    if (r.agentToken) bot.token = r.agentToken;
    db.saveBot(bot);
    report.refounded++;
  }

  // New bots, up to the plan.
  const missing = Math.max(0, view.plan.bots - known.length);
  const characters = dealCharacters(missing, opts.rng);
  const sworn = view.plan.botClans * view.plan.botClanSize;
  const swornSoFar = new Map<string, number>();
  for (const bot of known) if (bot.spokenFor) swornSoFar.set(bot.spokenFor, (swornSoFar.get(bot.spokenFor) ?? 0) + 1);
  const hasFounder = new Set(known.filter((x) => x.founder && x.spokenFor).map((x) => x.spokenFor!));

  for (let i = 0; i < missing; i++) {
    // Fill the bot clans first, evenly, then the free agents.
    let spokenFor: string | null = null;
    if ([...swornSoFar.values()].reduce((a, b) => a + b, 0) < sworn) {
      const tags = Array.from({ length: view.plan.botClans }, (_, c) => clanTag(c));
      spokenFor = tags.sort((a, b) => (swornSoFar.get(a) ?? 0) - (swornSoFar.get(b) ?? 0))[0] ?? null;
      if (spokenFor && (swornSoFar.get(spokenFor) ?? 0) >= view.plan.botClanSize) spokenFor = null;
    }
    const name = freshName(taken, opts.rng);
    const race = races[Math.floor(opts.rng() * races.length)];
    const r = await game.found({ name, race, spokenFor: spokenFor ?? undefined });
    if (!r.ok || !r.agentToken) {
      report.failed.push(`${name}: ${r.ok ? "no key returned" : r.error}`);
      continue;
    }
    const founder = Boolean(spokenFor && !hasFounder.has(spokenFor));
    if (spokenFor) {
      swornSoFar.set(spokenFor, (swornSoFar.get(spokenFor) ?? 0) + 1);
      hasFounder.add(spokenFor);
    }
    const kind: BotKind = opts.rng() < opts.guideShare ? "guide" : "playbook";
    const bot: BotRow = {
      botId: r.botId,
      token: r.agentToken,
      name,
      race,
      kind,
      character: characters[i],
      spokenFor,
      founder,
      eraNumber: r.eraNumber,
      playerId: r.playerId,
      // Spread the first logins over twenty minutes, so the world does not see
      // a hundred rulers arrive in the same second.
      nextLoginMs: opts.now() + opts.rng() * 20 * 60_000,
      lastTick: -1,
      wakeOffsetMin: Math.floor(opts.rng() * 24 * 60),
      retired: false,
    };
    db.saveBot(bot);
    report.founded++;
  }
  return report;
}
