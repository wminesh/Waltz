import { NextRequest, NextResponse } from "next/server";
import { getStakeholderPrepBrief } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const brief = getStakeholderPrepBrief(id);
  if (!brief) {
    return NextResponse.json(
      { error: "Stakeholder not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({ brief });
}
