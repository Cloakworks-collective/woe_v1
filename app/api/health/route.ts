// Railway's health check for the web service: up, and can it reach the
// database. Open (no secrets in it), uncached.
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const d = db();
  let database = "not configured";
  if (d) {
    try {
      await d.query("select 1");
      database = "ok";
    } catch {
      return NextResponse.json({ ok: false, database: "unreachable" }, { status: 503 });
    }
  }
  return NextResponse.json({ ok: true, database });
}
