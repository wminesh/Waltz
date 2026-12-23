import { NextRequest, NextResponse } from "next/server";
import {
  getAutosaveStatus,
  readAutosaveSnapshot,
  writeAutosaveSnapshot,
} from "@/lib/autosave";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const includePayload = req.nextUrl.searchParams.get("payload") === "1";
  const download = req.nextUrl.searchParams.get("download") === "1";

  if (download) {
    const snapshot = readAutosaveSnapshot();
    if (!snapshot) {
      return NextResponse.json(
        { error: "No local auto-save snapshot found." },
        { status: 404 }
      );
    }
    return new NextResponse(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="waltz-latest-autosave.json"',
      },
    });
  }

  const status = getAutosaveStatus();
  if (includePayload) {
    const snapshot = readAutosaveSnapshot();
    return NextResponse.json({ status, payload: snapshot });
  }

  return NextResponse.json({ status });
}

export async function POST() {
  try {
    const { status, payload } = writeAutosaveSnapshot();
    return NextResponse.json({ ok: true, status, payload });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to write local auto-save snapshot.",
      },
      { status: 500 }
    );
  }
}
