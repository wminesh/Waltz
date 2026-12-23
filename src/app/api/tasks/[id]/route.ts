import { NextRequest, NextResponse } from "next/server";
import { deleteTask, updateTask } from "@/lib/db";
import { isPlainObject, jsonError, parseTaskPriority } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400 }
      );
    }

    const patch: Parameters<typeof updateTask>[1] = {};

    if (body.title !== undefined) {
      if (typeof body.title !== "string" || !body.title.trim()) {
        return NextResponse.json(
          { error: "Task title cannot be empty." },
          { status: 400 }
        );
      }
      patch.title = body.title;
    }
    if (body.done !== undefined) {
      patch.done = Boolean(body.done);
    }
    if (body.project_id !== undefined) {
      patch.project_id =
        typeof body.project_id === "string" && body.project_id.trim()
          ? body.project_id.trim()
          : null;
    }
    if (body.assignee !== undefined) {
      if (typeof body.assignee !== "string") {
        return NextResponse.json(
          { error: "Assignee must be a string." },
          { status: 400 }
        );
      }
      patch.assignee = body.assignee;
    }
    if (body.due_date !== undefined) {
      if (typeof body.due_date !== "string") {
        return NextResponse.json(
          { error: "Due date must be a string." },
          { status: 400 }
        );
      }
      patch.due_date = body.due_date;
    }
    if (body.priority !== undefined) {
      const priority = parseTaskPriority(body.priority);
      if (!priority) {
        return NextResponse.json(
          { error: `Invalid priority "${String(body.priority)}".` },
          { status: 400 }
        );
      }
      patch.priority = priority;
    }
    if (body.archived_at !== undefined) {
      patch.archived_at =
        typeof body.archived_at === "string" ? body.archived_at : null;
    }

    const task = updateTask(id, patch);
    if (!task) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ task });
  } catch (err) {
    return jsonError(err, "Failed to update task", 400);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ok = deleteTask(id);
    if (!ok) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err, "Failed to delete task", 500);
  }
}
