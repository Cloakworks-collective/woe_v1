// GET /api/spectate — the latest public spectator snapshot (§14.5). Reads one
// indexed row (the top-N ladder + crown state written each tick by §14.4),
// never recomputing the ladder per viewer. Public: no auth. Returns
// { empty: true } when there's no snapshot yet (e.g. Supabase not configured).

import { NextResponse } from "next/server";
import { latestSpectatorSnapshot } from "@/lib/server/analytics";

export const dynamic = "force-dynamic";

export async function GET() {
  const snap = await latestSpectatorSnapshot();
  return NextResponse.json(snap ?? { empty: true }, {
    // The snapshot changes once a tick; a short shared cache turns every
    // spectator's 5-second poll into one read of the store.
    headers: { "cache-control": "public, s-maxage=15, stale-while-revalidate=60" },
  });
}
