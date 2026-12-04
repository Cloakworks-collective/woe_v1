import { cache } from "react";
import { rankingScore } from "@/lib/engine";
import { listedPlayers } from "./listed";
import type { World } from "./store";

export { listedPlayers, visibleTo } from "./listed";

/**
 * Every empire's ranking score, worked out ONCE per request.
 *
 * Scoring an empire walks its whole army, and a ladder page used to do it two
 * or three times per empire — once to sort, again per row, again inside a
 * sort comparator. Take the map at the top of a page or route and read from
 * it. Inside a server render React keeps one map per request; anywhere else
 * (a route handler, a test) the call simply builds it, so take it once.
 */
export const ladderScores = cache(
  (world: World): Map<string, number> =>
    // Listed empires only, so a rank read off this map never counts a guest.
    new Map(listedPlayers(world).map((p) => [p.id, rankingScore(p)])),
);
