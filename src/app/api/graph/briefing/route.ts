import { NextRequest, NextResponse } from "next/server";
import { getEntityBriefing } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id parameter" }, { status: 400 });
  }
  const briefing = getEntityBriefing(id);
  if (!briefing) {
    return NextResponse.json({ error: "Entity not found" }, { status: 404 });
  }
  return NextResponse.json({ briefing });
}
