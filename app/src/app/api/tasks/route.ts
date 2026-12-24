import { NextRequest, NextResponse } from "next/server";
import { createTask, listTasks } from "@/lib/db";
import { isPlainObject, jsonError, parseTaskPriority } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const doneParam = searchParams.get("done");
    const done =
      doneParam === "true" ? true : doneParam === "false" ? false : undefined;
    const archived = searchParams.get("archived") === "true";
    const includeArchived = searchParams.get("includeArchived") === "true";
    const project_id = searchParams.get("project_id") || undefined;
    const source_entity_id = searchParams.get("source_entity_id") || undefined;
    const assignee = searchParams.get("assignee") || undefined;

    const tasks = listTasks({
      done,
      project_id,
      source_entity_id,
      assignee,
      archived,
      includeArchived,
    });
    return NextResponse.json({ tasks });
  } catch (err) {
    return jsonError(err, "Failed to list tasks", 500);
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
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Task title is required" },
        { status: 400 }
      );
    }

    const priority =
      body.priority !== undefined ? parseTaskPriority(body.priority) : "medium";
    if (!priority) {
      return NextResponse.json(
        { error: `Invalid priority "${String(body.priority)}".` },
        { status: 400 }
      );
    }

    const task = createTask({
      title: body.title,
      source_entity_id:
        typeof body.source_entity_id === "string" && body.source_entity_id.trim()
          ? body.source_entity_id.trim()
          : null,
      project_id:
        typeof body.project_id === "string" && body.project_id.trim()
          ? body.project_id.trim()
          : null,
      assignee: typeof body.assignee === "string" ? body.assignee : "",
      due_date: typeof body.due_date === "string" ? body.due_date : "",
      priority,
    });
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return jsonError(err, "Failed to create task", 400);
  }
}
