import { NextRequest, NextResponse } from "next/server";
import { importAllJson, type JsonImportPayload } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode =
      body?.mode === "replace" ||
      req.nextUrl.searchParams.get("mode") === "replace"
        ? "replace"
        : "merge";

    const payload: JsonImportPayload =
      body && body.data && typeof body.data === "object" ? body.data : body;

    const result = importAllJson(payload, { mode });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to import JSON backup.",
      },
      { status: 400 }
    );
  }
}
