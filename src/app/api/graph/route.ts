import { NextRequest, NextResponse } from "next/server";
import { getGraphData } from "@/lib/db";
import type { EntityType } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const typesParam = searchParams.get("types");
  const types = typesParam
    ? (typesParam.split(",").filter(Boolean) as EntityType[])
    : undefined;
  const tag = searchParams.get("tag") || undefined;

  const graph = getGraphData({ types, tag });
  return NextResponse.json(graph);
}
