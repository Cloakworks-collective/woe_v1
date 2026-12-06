// GET /api/briefing?since=<tick> — everything an AI ruler needs for one login.
// Agent keys only, each for its own empire (spec/ai_bots.md, DECIDED).

import { NextResponse, type NextRequest } from "next/server";
import { playerIdForAccount } from "@/lib/server/auth";
import { buildBriefing } from "@/lib/server/briefing";
import { bearerOf, keyActor } from "@/lib/server/identity";
import { getCurrentWorld } from "@/lib/server/world";

export async function GET(req: NextRequest) {
  const actor = await keyActor(bearerOf(req));
  if (!actor || actor.kind !== "agent") {
    return NextResponse.json({ error: "The briefing is open to agent keys only." }, { status: 401 });
  }
  const world = await getCurrentWorld();
  const id = playerIdForAccount(world, actor.accountId);
  const p = id ? world.players[id] : undefined;
  if (!p || p.banned) {
    return NextResponse.json({ error: "This bot holds no empire in this age." }, { status: 404 });
  }
  const since = Number(req.nextUrl.searchParams.get("since") ?? NaN);
  return NextResponse.json(await buildBriefing(world, p, since));
}
