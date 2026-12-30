import { NextRequest, NextResponse } from "next/server";
import {
  deleteEntity,
  getBacklinks,
  getDeleteImpact,
  getEntity,
  getOutgoingLinks,
  getRelatedContext,
  listTasksForEntity,
  updateEntity,
} from "@/lib/db";
import {
  isPlainObject,
  jsonError,
  parseEntityType,
  parseHorizon,
} from "@/lib/api-utils";
import type { EntityMeta, EntityType, ProjectHorizon } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (req.nextUrl.searchParams.get("impact") === "1") {
      const entity = getEntity(id);
      if (!entity) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      const impact = getDeleteImpact(id);
      return NextResponse.json({ impact });
    }
    const entity = getEntity(id);
    if (!entity) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const backlinks = getBacklinks(id);
    const outgoingLinks = getOutgoingLinks(id);
    const relatedContext = getRelatedContext(id);
    const tasks = listTasksForEntity(id, entity.type, entity.title);

    return NextResponse.json({
      entity,
      backlinks,
      outgoingLinks,
      relatedContext,
      tasks,
    });
  } catch (err) {
    return jsonError(err, "Failed to load entity", 500);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = getEntity(id);
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const body = await req.json();
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400 }
      );
    }

    const patch: Partial<{
      type: EntityType;
      title: string;
      body: string;
      status: string;
      horizon: ProjectHorizon;
      quarter: string;
      meta: EntityMeta;
    }> = {};

    if (body.type !== undefined) {
      const parsedType = parseEntityType(body.type);
      if (!parsedType) {
        return NextResponse.json(
          { error: `Invalid entity type "${String(body.type)}".` },
          { status: 400 }
        );
      }
      patch.type = parsedType;
    }

    if (body.title !== undefined) {
      if (typeof body.title !== "string") {
        return NextResponse.json(
          { error: "Title must be a string." },
          { status: 400 }
        );
      }
      patch.title = body.title;
    }

    if (body.body !== undefined) {
      if (typeof body.body !== "string") {
        return NextResponse.json(
          { error: "Body must be a string." },
          { status: 400 }
        );
      }
      patch.body = body.body;
    }

    if (body.status !== undefined) {
      if (typeof body.status !== "string") {
        return NextResponse.json(
          { error: "Status must be a string." },
          { status: 400 }
        );
      }
      patch.status = body.status;
    }

    if (body.horizon !== undefined) {
      const parsedHorizon = parseHorizon(body.horizon);
      if (parsedHorizon === null) {
        return NextResponse.json(
          { error: `Invalid horizon "${String(body.horizon)}".` },
          { status: 400 }
        );
      }
      patch.horizon = parsedHorizon;
    }

    if (body.quarter !== undefined) {
      if (typeof body.quarter !== "string") {
        return NextResponse.json(
          { error: "Quarter must be a string." },
          { status: 400 }
        );
      }
      patch.quarter = body.quarter;
    }

    if (body.meta !== undefined) {
      if (!isPlainObject(body.meta)) {
        return NextResponse.json(
          { error: "Metadata must be a JSON object." },
          { status: 400 }
        );
      }
      patch.meta = body.meta as EntityMeta;
    }

    const nextType = patch.type ?? existing.type;
    const isConvertingToProjectLinked =
      (nextType === "decision" || nextType === "meeting") &&
      existing.type !== nextType;
    const isClearingProjectId =
      patch.meta !== undefined &&
      "projectId" in patch.meta &&
      (typeof patch.meta.projectId !== "string" || !patch.meta.projectId.trim());

    // Require a linked project when converting to a decision/meeting or explicitly unsetting projectId;
    // allow editing title/status/body on legacy/imported items that were created without one.
    if (
      (nextType === "decision" || nextType === "meeting") &&
      (isConvertingToProjectLinked || isClearingProjectId)
    ) {
      const mergedProjectId =
        patch.meta && "projectId" in patch.meta
          ? patch.meta.projectId
          : existing.meta.projectId;
      if (typeof mergedProjectId !== "string" || !mergedProjectId.trim()) {
        return NextResponse.json(
          {
            error:
              nextType === "decision"
                ? "A decision must be associated with a project."
                : "A meeting must be associated with a project.",
          },
          { status: 400 }
        );
      }
    }

    const updated = updateEntity(id, patch);
    if (!updated) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ entity: updated });
  } catch (err) {
    return jsonError(err, "Failed to update entity", 400);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const permanent = req.nextUrl.searchParams.get("permanent") === "1";
    const childActionParam = req.nextUrl.searchParams.get("childAction");
    const childAction =
      childActionParam === "unlink" || childActionParam === "cascade"
        ? childActionParam
        : undefined;
    const ok = deleteEntity(id, { permanent, childAction });
    if (!ok) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, permanent });
  } catch (err) {
    return jsonError(err, "Failed to delete entity", 500);
  }
}
