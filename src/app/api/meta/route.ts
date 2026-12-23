import { NextResponse } from "next/server";
import {
  clearSampleData,
  getAllTags,
  getWorkspaceCounts,
  hasSampleData,
} from "@/lib/db";
import { jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tags = getAllTags();
    const sample = hasSampleData();
    const counts = getWorkspaceCounts();

    return NextResponse.json({
      tags,
      hasSampleData: sample,
      counts,
    });
  } catch (err) {
    return jsonError(err, "Failed to load workspace metadata", 500);
  }
}

export async function DELETE() {
  try {
    const result = clearSampleData();
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err, "Failed to clear sample data", 500);
  }
}
