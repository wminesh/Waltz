import { NextRequest, NextResponse } from "next/server";
import { createEntity, listEntities } from "@/lib/db";
import type { EntityType } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = (searchParams.get("type") || undefined) as EntityType | undefined;
  const status = searchParams.get("status") || undefined;
  const tag = searchParams.get("tag") || undefined;

  const entities = listEntities({ type, status, tag });
  return NextResponse.json({ entities });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const type = (body.type || "capture") as EntityType;
    const meta = body.meta || {};

    if (
      type === "decision" &&
      (typeof meta.projectId !== "string" || !meta.projectId.trim())
    ) {
      return NextResponse.json(
        { error: "A decision must be associated with a project." },
        { status: 400 }
      );
    }

    const entity = createEntity({
      type,
      title: body.title || "Untitled",
      body: body.body || "",
      status: body.status,
      horizon: body.horizon || "",
      quarter: body.quarter || "",
      meta,
    });
    return NextResponse.json({ entity }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create entity" },
      { status: 400 }
    );
  }
}
