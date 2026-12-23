import { NextRequest, NextResponse } from "next/server";
import {
  deleteEntity,
  getBacklinks,
  getEntity,
  getOutgoingLinks,
  getRelatedContext,
  listTasks,
  updateEntity,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const entity = getEntity(id);
  if (!entity) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const backlinks = getBacklinks(id);
  const outgoingLinks = getOutgoingLinks(id);
  const relatedContext = getRelatedContext(id);
  const normalizedTitle = entity.title.trim().toLowerCase();
  const tasks = listTasks().filter((t) => {
    if (t.source_entity_id === id || t.project_id === id) return true;
    if (
      entity.type === "stakeholder" &&
      t.assignee &&
      t.assignee.trim().toLowerCase() === normalizedTitle
    ) {
      return true;
    }
    return false;
  });

  return NextResponse.json({
    entity,
    backlinks,
    outgoingLinks,
    relatedContext,
    tasks,
  });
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
    const nextType = body.type ?? existing.type;
    if (nextType === "decision") {
      const mergedProjectId =
        body.meta && "projectId" in body.meta
          ? body.meta.projectId
          : existing.meta.projectId;
      if (typeof mergedProjectId !== "string" || !mergedProjectId.trim()) {
        return NextResponse.json(
          { error: "A decision must be associated with a project." },
          { status: 400 }
        );
      }
    }

    const updated = updateEntity(id, body);
    if (!updated) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ entity: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update entity" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const permanent = req.nextUrl.searchParams.get("permanent") === "1";
  const ok = deleteEntity(id, { permanent });
  if (!ok) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, permanent });
}
