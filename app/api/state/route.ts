// GET /api/state — the player's own empire as JSON (CLI / agent clients).
// Everything here is information the web UI already shows its owner.

import { NextResponse, type NextRequest } from "next/server";
import { resolvePlayerId } from "@/lib/server/auth";
import { stateView } from "@/lib/server/stateView";
import { getCurrentWorld } from "@/lib/server/world";

export async function GET(req: NextRequest) {
  // Advances the clock only when something is actually owed, and persists it
  // when it does (§14.1) — see getCurrentWorld.
  const world = await getCurrentWorld();

  const playerId = await resolvePlayerId(req, world);
  const p = playerId ? world.players[playerId] : undefined;
  if (!p) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  return NextResponse.json(await stateView(world, p));
}
