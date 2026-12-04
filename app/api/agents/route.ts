// /api/agents — an operator's bots (spec/auth.md §5). Operator keys only.
//
//   POST {name, race [, botId] [, spokenFor] [, rotate]}   found a bot's empire
//   GET                                                     the plan and the bots

import { NextResponse, type NextRequest } from "next/server";
import { botPlan, foundAgent, listAgents, operatorFor } from "@/lib/server/agents";
import { bearerOf } from "@/lib/server/identity";
import { getCurrentWorld } from "@/lib/server/world";

const refused = () => NextResponse.json({ error: "An operator key is required." }, { status: 401 });

export async function POST(req: NextRequest) {
  const op = await operatorFor(bearerOf(req));
  if (!op) return refused();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const world = await getCurrentWorld();
  const r = await foundAgent(op, world, body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ...r, era: world.meta.eraName, eraNumber: world.meta.eraNumber, tick: world.meta.tickNumber });
}

export async function GET(req: NextRequest) {
  const op = await operatorFor(bearerOf(req));
  if (!op) return refused();
  const world = await getCurrentWorld();
  return NextResponse.json({
    era: world.meta.eraName,
    eraNumber: world.meta.eraNumber,
    tick: world.meta.tickNumber,
    winner: world.meta.winner ?? null,
    plan: botPlan(world),
    botCap: op.botCap,
    bots: await listAgents(op, world),
  });
}
