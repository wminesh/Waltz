import { NextRequest, NextResponse } from "next/server";
import { previewJsonImport } from "@/lib/db";
import { normalizeFlexibleJsonPayload } from "@/lib/json-normalizer";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const raw =
      body && body.data && typeof body.data === "object" ? body.data : body;
    const payload = normalizeFlexibleJsonPayload(raw);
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
