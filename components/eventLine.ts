import { REVENGE_WINDOW_HOURS } from "@/lib/constants";
import type { GameEvent } from "@/lib/engine";
import { fmt } from "@/lib/format";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pretty = (s: string) => cap(s.replace(/_/g, " "));
const plural = (n: number, word: string) => (n === 1 ? word : `${word}s`);

export function eventLine(e: GameEvent): string {
  switch (e.type) {
    case "starvation": return "☠ The granaries stand empty — the realm freezes, and all labour ceases.";
    case "fed": return "🍞 Bread returns to the tables; the folk take up their tools anew.";
    case "mercsDefected": return `🏳 ${e.count} unpaid ${plural(e.count, "sellsword")} stole away in the night.`;
    case "dailyRecruitment":
      return `🏘 ${e.arrived} ${plural(e.arrived, "soul")} arrived to swell the realm${e.turnedAway > 0 ? ` — though ${e.turnedAway} found no roof and wandered on` : ""}.`;
    case "scattering": return `🏃 ${e.lost} frightened ${plural(e.lost, "peasant")} fled into the dark!`;
    case "researchComplete": return `📚 The scholars unveil ${pretty(e.field)}, mastery reaching level ${e.level}.`;
    case "buildComplete": return `🏗 The ${pretty(e.building)} rises to level ${e.level}, stone upon stone.`;
    case "attacked": return `⚔ ${e.byName} fell upon us in ${e.mode}! We may answer with revenge for ${REVENGE_WINDOW_HOURS} hours.`;
    // This event goes to the ATTACKER alone (the defender gets "attacked"),
    // so "we" is always right — the old line said "attacker carried the day"
    // and left the reader to work out that the attacker was them.
    case "battleResult":
      return `⚔ Our ${e.mode}${e.targetName ? ` on ${e.targetName}` : ""} — ${
        e.victor === "attacker" ? "we carried the day" : e.victor === "defender" ? "we were thrown back" : "no ground changed hands"
      }.`;
    // A TIDING, not the report. These used to paste the whole finding into the
    // feed — a survey of the coffers is nine numbers and arrived as a
    // 200-character run of parenthesised asides, which buried every other
    // event around it and was unreadable anyway. The figures live on the
    // intelligence desk in columns; this says only that they arrived.
    // The engine's own line for each: which mission, what it did, who was
    // caught. Older tidings carry no line and fall back to the bare fact.
    case "spyReport":
      return `🗡 ${e.detail || `${e.op} against ${e.targetName}.`}`;
    case "spiesCaught":
      return `🗡 ${e.detail || `We seized ${e.executed} spies of ${e.attackerName} (${e.op}).`}`;
    case "sabotaged": return `🔥 ${e.detail}`;
    // The engine's own line: it says which mission, and whether the scouts
    // reported, refused or came back with nothing.
    case "scoutReport": return `👁 ${e.detail || `Scouts return from ${e.targetName}.`}`;
    case "marketSale": return `⚖ At the Bazaar, ${fmt(e.amount)} ${e.resource} fetched ${fmt(e.goldNet)} gold (the fee taken).`;
    case "clanEvent": return `🛡 ${e.detail}`;
    case "clanWar": return `⚔ ${e.detail}`;
    case "crownClock":
      if (e.scope === "overlord") {
        return e.gained
          ? "👑 You reign as #1 above the floor — your Grand Overlord clock is now ticking!"
          : "👑 You are no longer the eligible #1 — your Grand Overlord clock has stopped.";
      }
      return e.gained
        ? `🛡 Your clan ${e.who} leads the realm — the Clan Victory clock is now ticking!`
        : `🛡 Your clan ${e.who} has lost the lead — the Clan Victory clock has stopped.`;
    case "info": return e.detail;
  }
}

/**
 * Where a tiding's full account lives, if it has one.
 *
 * The feed is a list of things that happened; the report is what happened. Any
 * event carrying more than one line of substance links out to it rather than
 * inlining it — covert work to the intelligence desk, a battle to its own
 * report. Returns undefined for tidings that are complete in themselves.
 */
export function eventHref(e: GameEvent): string | undefined {
  switch (e.type) {
    case "scoutReport":
    case "spyReport":
    case "spiesCaught":
    case "sabotaged":
      // No id, no link. This used to fall back to a bare list page, which
      // promised a report and delivered an index — and for every tiding filed
      // before covert records existed that index was EMPTY, so the one case the
      // fallback was written for was the one case it read as broken. A tiding
      // with nothing behind it should simply not offer to show you anything.
      return e.reportId ? `/report/${e.reportId}` : undefined;
    case "battleResult":
    case "attacked":
      return e.battleId ? `/battle/${e.battleId}` : undefined;
    default:
      return undefined;
  }
}

/** What the link says. Named for what you will READ, not "view details". */
export function eventLinkLabel(e: GameEvent): string {
  switch (e.type) {
    case "scoutReport":
    case "spyReport":
    case "spiesCaught":
    case "sabotaged":
      return "read the report";
    case "battleResult":
    case "attacked":
      return "read the battle report";
    default:
      return "read more";
  }
}

export type EventTone = "war" | "shadow" | "danger" | "growth" | "trade" | "clan" | "crown" | "info";

/** Colour family for a tiding, so the Chronicle reads at a glance. */
export function eventTone(e: GameEvent): EventTone {
  switch (e.type) {
    case "attacked":
    case "battleResult":
      return "war";
    case "spyReport":
    case "spiesCaught":
    case "sabotaged":
    case "scoutReport":
      return "shadow";
    case "starvation":
    case "scattering":
    case "mercsDefected":
      return "danger";
    case "dailyRecruitment":
    case "fed":
    case "researchComplete":
    case "buildComplete":
      return "growth";
    case "marketSale":
      return "trade";
    case "clanEvent":
      return "clan";
    case "clanWar":
      return "war";
    case "crownClock":
      return "crown";
    case "info":
      return "info";
  }
}

/**
 * Which plate a tiding wears in the chronicle.
 *
 * The feed used to paint every event with its TONE glyph, so a raid, a castle
 * assault, a bombardment and a revenge were one identical war icon, and every
 * covert op — arson, theft, a survey of the coffers, a stolen research level —
 * was one identical shadow icon. Tone is the right thing for colour and the
 * wrong thing for a picture: it says how to feel about the entry, not what
 * happened in it.
 *
 * Returns a name in /art/ui/icons, or undefined to fall back to the tone glyph.
 */
const MODE_ICON: Record<string, string> = {
  raid: "horse",
  siege: "castle",
  bombard: "blast",
  revenge: "skull",
};

const OP_ICON: Record<string, string> = {
  // Scouts — what was looked at.
  steal_gold: "coin",
  sabotage_battlements: "brick",
  survey_resources: "caravan",
  survey_gold: "coin",
  map_army: "army",
  map_buildings: "brick",
  map_population: "army",
  map_veterancy: "army",
  map_research: "research",
  map_siege: "siege",
  map_defences: "brick",
  map_orders: "idea",
  // Missions filed before the 2026-11 rework, still in the five-day log.
  survey_coffers: "coin",
  map_walls: "brick",
  // Spies — what was done.
  torch_stores: "fire",
  steal_resources: "caravan",
  sabotage_siege: "siege",
  sabotage_walls: "brick",
  incite_unrest: "warning",
  sow_doubt: "idea",
  assassinate_scouts: "skull",
  steal_research: "research",
};

export function eventIcon(e: GameEvent): string | undefined {
  switch (e.type) {
    case "attacked":
    case "battleResult":
      return MODE_ICON[e.mode];
    case "scoutReport":
      return (e.opId && OP_ICON[e.opId]) ?? "spyglass";
    case "spyReport":
      // A mission that was undone is a different event from one that landed,
      // whatever it was trying to do.
      return e.caught ? "lock" : ((e.opId && OP_ICON[e.opId]) ?? "skull");
    case "spiesCaught":
      return "target";
    case "sabotaged":
      return (e.opId && OP_ICON[e.opId]) ?? "fire";
    case "researchComplete":
      return "research";
    case "buildComplete":
      return "build";
    case "dailyRecruitment":
      return "houses";
    case "scattering":
      return "warning";
    case "starvation":
      return "skull";
    case "marketSale":
      return "market";
    case "clanEvent":
    case "clanWar":
      return "clan";
    case "crownClock":
      return "crown";
    default:
      return undefined;
  }
}
