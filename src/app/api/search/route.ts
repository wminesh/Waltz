import { NextRequest, NextResponse } from "next/server";
import { searchEntities } from "@/lib/db";
import type { EntityType } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const type = (searchParams.get("type") || undefined) as EntityType | undefined;
  const tag = searchParams.get("tag") || undefined;

  const results = searchEntities(q, { type, tag, limit: 40 });
  return NextResponse.json({ results });
}
