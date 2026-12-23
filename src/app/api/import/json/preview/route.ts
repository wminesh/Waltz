import { NextRequest, NextResponse } from "next/server";
import { previewJsonImport, type JsonImportPayload } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const payload: JsonImportPayload =
      body && body.data && typeof body.data === "object" ? body.data : body;
    const preview = previewJsonImport(payload);
    return NextResponse.json({ ok: true, preview });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to preview JSON import.",
      },
      { status: 400 }
    );
  }
}
