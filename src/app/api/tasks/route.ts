import { NextRequest, NextResponse } from "next/server";
import { createTask, listTasks } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const doneParam = searchParams.get("done");
  const done =
    doneParam === "true" ? true : doneParam === "false" ? false : undefined;
  const archived = searchParams.get("archived") === "true";
  const includeArchived = searchParams.get("includeArchived") === "true";
  const project_id = searchParams.get("project_id") || undefined;
  const assignee = searchParams.get("assignee") || undefined;

  const tasks = listTasks({
    done,
    project_id,
    assignee,
    archived,
    includeArchived,
  });
  return NextResponse.json({ tasks });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body.title || !String(body.title).trim()) {
      return NextResponse.json(
        { error: "Task title is required" },
        { status: 400 }
      );
    }
    const task = createTask({
      title: body.title,
      project_id: body.project_id || null,
      assignee: body.assignee || "",
      due_date: body.due_date || "",
      priority: body.priority || "medium",
    });
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create task" },
      { status: 400 }
    );
  }
}
