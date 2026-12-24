import { NextRequest, NextResponse } from "next/server";
import { searchEntities, searchTasks } from "@/lib/db";
import { jsonError, parseEntityType } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q") || "";
    const rawType = searchParams.get("type") || "";
    const tag = searchParams.get("tag") || undefined;

    if (rawType === "task") {
      const tasks = searchTasks(q, 25);
      return NextResponse.json({ results: [], tasks });
    }

    const type = rawType ? parseEntityType(rawType) : undefined;
    if (rawType && !type) {
      return NextResponse.json(
        { error: `Invalid search type "${rawType}".` },
        { status: 400 }
      );
    }

    const results = searchEntities(q, {
      type: type || undefined,
      tag,
      limit: 40,
    });
    const tasks = !type && !tag ? searchTasks(q, 15) : [];
    return NextResponse.json({ results, tasks });
  } catch (err) {
    return jsonError(err, "Search failed", 500);
  }
}
