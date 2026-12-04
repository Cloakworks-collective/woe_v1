// GET /api/catalog — every command and its arguments. Public.

import { NextResponse } from "next/server";
import { CATALOG } from "@/lib/server/catalog";

export function GET() {
  return NextResponse.json({ commands: CATALOG });
}
