// GET /api/spectate — the latest public spectator snapshot (§14.5). Reads one
// indexed row (the top-N ladder + crown state written each tick by §14.4),
// never recomputing the ladder per viewer. Public: no auth.
//
// A snapshot older than the world's current turn is refreshed first: the tick
// writes one, but a tick that stalled (or a local server, where nothing calls
// /api/tick) left the Watchtower showing a picture days old. Refreshing costs
// one write per turn at most — the next viewer finds it current. Without
// Supabase the snapshot is built from the world on the spot.

import { NextResponse } from "next/server";
import { buildSpectatorSnapshot, latestSpectatorSnapshot, writeSpectatorSnapshot } from "@/lib/server/analytics";
import { getSupabaseClient } from "@/lib/server/store";
import { getCurrentWorld } from "@/lib/server/world";

export const dynamic = "force-dynamic";

export async function GET() {
  const world = await getCurrentWorld();
  if (world.meta.betweenAges) return NextResponse.json({ empty: true });

  let snap = await latestSpectatorSnapshot();
  const stale = !snap || snap.tick < world.meta.tickNumber || snap.eraName !== world.meta.eraName;
  if (stale && getSupabaseClient()) {
    await writeSpectatorSnapshot(world);
    snap = await latestSpectatorSnapshot();
  }
  if (!snap || stale) snap = buildSpectatorSnapshot(world);

  return NextResponse.json(snap, {
    // The snapshot changes once a tick; a short shared cache turns every
    // spectator's poll into one read of the store.
    headers: { "cache-control": "public, s-maxage=15, stale-while-revalidate=60" },
  });
}
