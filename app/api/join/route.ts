// POST /api/join — found this age's empire from the terminal: {name, race}.
//
// Requires an API key. Founding used to be the one unauthenticated endpoint,
// minting an account on the spot — which made it the one way to create an
// empire without a browser, and so without any of the limits on guests
// (spec/auth.md §4). A key belongs to a saved account, so this now founds
// under that account, and one-empire-per-age applies as it does everywhere.

import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { RACES } from "@/lib/constants";
import type { Race } from "@/lib/constants/races";
import { bearerOf, keyActor } from "@/lib/server/identity";
import { runCommand } from "@/lib/server/pipeline";
import { getWorld } from "@/lib/server/world";
import { syncCharter } from "@/lib/server/purchases";

export async function POST(req: NextRequest) {
  const actor = await keyActor(bearerOf(req));
  if (!actor) {
    return NextResponse.json(
      { error: "An API key is required. Sign in at the website, then mint one in the Command View." },
      { status: 401 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as { name?: string; race?: string };
  const name = String(body.name ?? "").trim().slice(0, 30);
  const race = String(body.race ?? "human") as Race;

  if (name.length < 2) {
    return NextResponse.json({ error: "Name your empire (2+ letters)." }, { status: 400 });
  }
  if (!(race in RACES)) {
    return NextResponse.json(
      { error: `Unknown race — choose one of: ${Object.keys(RACES).join(", ")}.` },
      { status: 400 },
    );
  }

  const id = randomUUID();
  const r = await runCommand(id, "createEmpire", { name, race, accountId: actor.accountId, guest: !actor.verified });
  if (!r.ok) {
    return NextResponse.json({ error: r.message }, { status: /taken|already rule/i.test(r.message ?? "") ? 409 : 400 });
  }

  if (actor.verified) await syncCharter(actor.accountId).catch((e) => console.error("[charter]", e));
  const world = await getWorld();
  return NextResponse.json({ ok: true, playerId: id, name, race, era: world.meta.eraName, tick: world.meta.tickNumber });
}
