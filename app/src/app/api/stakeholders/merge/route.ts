import { NextRequest, NextResponse } from "next/server";
import { mergeStakeholders } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const sourceId = typeof body.sourceId === "string" ? body.sourceId : "";
    const targetId = typeof body.targetId === "string" ? body.targetId : "";

    const result = mergeStakeholders(sourceId, targetId);
    return NextResponse.json({ result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to merge stakeholders",
      },
      { status: 400 }
    );
  }
}
