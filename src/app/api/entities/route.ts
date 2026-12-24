import { NextRequest, NextResponse } from "next/server";
import { createEntity, listEntities } from "@/lib/db";
import {
  isPlainObject,
  jsonError,
  parseEntityType,
  parseHorizon,
} from "@/lib/api-utils";
import type { EntityMeta } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawType = searchParams.get("type");
    const type = rawType ? parseEntityType(rawType) : undefined;
    if (rawType && !type) {
      return NextResponse.json(
        { error: `Invalid entity type "${rawType}".` },
        { status: 400 }
      );
    }
    const status = searchParams.get("status") || undefined;
    const tag = searchParams.get("tag") || undefined;

    const entities = listEntities({
      type: type || undefined,
      status,
      tag,
    });
    return NextResponse.json({ entities });
  } catch (err) {
    return jsonError(err, "Failed to list entities", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400 }
      );
    }

    const type =
      body.type !== undefined ? parseEntityType(body.type) : "capture";
    if (!type) {
      return NextResponse.json(
        { error: `Invalid entity type "${String(body.type)}".` },
        { status: 400 }
      );
    }

    if (body.meta !== undefined && !isPlainObject(body.meta)) {
      return NextResponse.json(
        { error: "Entity metadata must be a JSON object." },
        { status: 400 }
      );
    }
    const meta = (body.meta || {}) as EntityMeta;

    if (
      (type === "decision" || type === "meeting") &&
      (typeof meta.projectId !== "string" || !meta.projectId.trim())
    ) {
      return NextResponse.json(
        {
          error:
            type === "decision"
              ? "A decision must be associated with a project."
              : "A meeting must be associated with a project.",
        },
        { status: 400 }
      );
    }

    const horizon =
      body.horizon !== undefined ? parseHorizon(body.horizon) : "";
    if (horizon === null) {
      return NextResponse.json(
        { error: `Invalid horizon "${String(body.horizon)}".` },
        { status: 400 }
      );
    }

    const entity = createEntity({
      type,
      title: typeof body.title === "string" ? body.title : "Untitled",
      body: typeof body.body === "string" ? body.body : "",
      status: typeof body.status === "string" ? body.status : undefined,
      horizon,
      quarter: typeof body.quarter === "string" ? body.quarter : "",
      meta,
    });
    return NextResponse.json({ entity }, { status: 201 });
  } catch (err) {
    return jsonError(err, "Failed to create entity", 400);
  }
}
