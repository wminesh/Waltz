import { NextRequest, NextResponse } from "next/server";
import {
  readAutosaveWithStatus,
  writeAutosaveSnapshot,
} from "@/lib/autosave";
import { jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const includePayload = req.nextUrl.searchParams.get("payload") === "1";
    const download = req.nextUrl.searchParams.get("download") === "1";

    const { status, payload } = readAutosaveWithStatus();

    if (download) {
      if (!payload) {
        return NextResponse.json(
          { error: "No local auto-save snapshot found." },
          { status: 404 }
        );
      }
      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="waltz-latest-autosave.json"',
        },
      });
    }

    if (includePayload) {
      return NextResponse.json({ status, payload });
    }

    return NextResponse.json({ status });
  } catch (err) {
    return jsonError(err, "Failed to read local auto-save snapshot.", 500);
  }
}

export async function POST() {
  try {
    const { status, payload } = writeAutosaveSnapshot();
    return NextResponse.json({ ok: true, status, payload });
  } catch (err) {
    return jsonError(err, "Failed to write local auto-save snapshot.", 500);
  }
}
