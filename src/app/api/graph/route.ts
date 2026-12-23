import { NextRequest, NextResponse } from "next/server";
import { getGraphData } from "@/lib/db";
import { jsonError, parseEntityType } from "@/lib/api-utils";
import type { EntityType } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const typesParam = searchParams.get("types");
    let types: EntityType[] | undefined;
    if (typesParam) {
      const parsed: EntityType[] = [];
      for (const raw of typesParam.split(",").filter(Boolean)) {
        const t = parseEntityType(raw);
        if (!t) {
          return NextResponse.json(
            { error: `Invalid entity type "${raw}".` },
            { status: 400 }
          );
        }
        parsed.push(t);
      }
      types = parsed;
    }
    const tag = searchParams.get("tag") || undefined;

    const graph = getGraphData({ types, tag });
    return NextResponse.json(graph);
  } catch (err) {
    return jsonError(err, "Failed to load knowledge graph", 500);
  }
}
