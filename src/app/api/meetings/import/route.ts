import { NextRequest, NextResponse } from "next/server";
import {
  buildImportPreview,
  commitMeetingImport,
} from "@/lib/meeting-import";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = body.mode === "commit" ? "commit" : "preview";
    const text = typeof body.text === "string" ? body.text : "";

    if (!text.trim()) {
      return NextResponse.json(
        { error: "Meeting report text is required" },
        { status: 400 }
      );
    }

    if (mode === "preview") {
      const preview = buildImportPreview(text);
      return NextResponse.json({ preview });
    }

    const result = commitMeetingImport({
      text,
      title: body.title,
      date: body.date,
      projectId: body.projectId,
      newProjectTitle: body.newProjectTitle,
      updateMeetingId: body.updateMeetingId,
      createStakeholders: body.createStakeholders,
      decisions: body.decisions,
      actionItems: body.actionItems,
    });

    return NextResponse.json({ result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to import meeting report",
      },
      { status: 400 }
    );
  }
}
