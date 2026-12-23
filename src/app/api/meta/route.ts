import { NextResponse } from "next/server";
import {
  clearSampleData,
  getAllTags,
  hasSampleData,
  listEntities,
  listTasks,
  listTrashedEntities,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const tags = getAllTags();
  const sample = hasSampleData();
  const entities = listEntities();
  const openTasks = listTasks({ done: false }).length;
  const unprocessedCaptures = entities.filter(
    (e) => e.type === "capture" && e.status === "unprocessed"
  ).length;
  const trashedEntities = listTrashedEntities().length;

  return NextResponse.json({
    tags,
    hasSampleData: sample,
    counts: {
      totalEntities: entities.length,
      unprocessedCaptures,
      openTasks,
      trashedEntities,
    },
  });
}

export async function DELETE() {
  const result = clearSampleData();
  return NextResponse.json(result);
}
