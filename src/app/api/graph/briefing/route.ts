import { NextRequest, NextResponse } from "next/server";
import { getEntityBriefing } from "@/lib/db";
import { jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "Missing id parameter" },
        { status: 400 }
      );
    }
    const briefing = getEntityBriefing(id);
    if (!briefing) {
      return NextResponse.json({ error: "Entity not found" }, { status: 404 });
    }
    return NextResponse.json({ briefing });
  } catch (err) {
    return jsonError(err, "Failed to generate briefing", 500);
  }
}
