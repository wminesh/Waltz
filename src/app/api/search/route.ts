import { NextRequest, NextResponse } from "next/server";
import { searchEntities, searchTasks } from "@/lib/db";
import type { EntityType } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const rawType = searchParams.get("type") || "";
  const tag = searchParams.get("tag") || undefined;

  if (rawType === "task") {
    const tasks = searchTasks(q, 25);
    return NextResponse.json({ results: [], tasks });
  }

  const type = (rawType || undefined) as EntityType | undefined;
  const results = searchEntities(q, { type, tag, limit: 40 });
  const tasks = !type && !tag ? searchTasks(q, 15) : [];
  return NextResponse.json({ results, tasks });
}
