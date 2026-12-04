// DELETE /api/agents/<botId> — retire one of the operator's bots.

import { NextResponse, type NextRequest } from "next/server";
import { operatorFor, retireAgent } from "@/lib/server/agents";
import { bearerOf } from "@/lib/server/identity";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const op = await operatorFor(bearerOf(req));
  if (!op) return NextResponse.json({ error: "An operator key is required." }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await retireAgent(op, id))) return NextResponse.json({ error: "No such bot under this operator." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
