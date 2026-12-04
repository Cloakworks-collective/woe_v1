// The cmd:* protocol endpoint (spec/architecture.md): one pipeline —
// auth → validate → apply (pure engine) → persist → events.
// Auth: the account token (Authorization: Bearer woe_…) for the CLI, or the
// browser session cookie.

import { NextResponse, type NextRequest } from "next/server";
import { resolvePlayerId } from "@/lib/server/auth";
import { runClientCommand } from "@/lib/server/pipeline";
import { getWorld } from "@/lib/server/world";

export async function POST(req: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  const playerId = await resolvePlayerId(req, await getWorld());
  if (!playerId) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { name } = await ctx.params;
  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // An agent may name its command, so a retry after a lost reply is answered
  // from the record and never runs twice (spec/auth.md §5). The key travels
  // with the arguments so it lands in the same commit as the command.
  delete args.__idem;
  const idem = req.headers.get("idempotency-key");
  if (idem) args.__idem = idem;
  const result = await runClientCommand(playerId, name, args);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
