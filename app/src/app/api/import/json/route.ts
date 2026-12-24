import { NextRequest, NextResponse } from "next/server";
import { importAllJson } from "@/lib/db";
import { normalizeFlexibleJsonPayload } from "@/lib/json-normalizer";
import type { ImportEntityResolution } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode =
      body?.mode === "replace" ||
      req.nextUrl.searchParams.get("mode") === "replace"
        ? "replace"
        : "merge";

    const raw =
      body && body.data && typeof body.data === "object" ? body.data : body;
    const payload = normalizeFlexibleJsonPayload(raw);

    const resolutions =
      body &&
      body.resolutions &&
      typeof body.resolutions === "object" &&
      !Array.isArray(body.resolutions)
        ? (body.resolutions as Record<string, ImportEntityResolution>)
        : undefined;

    const result = importAllJson(payload, { mode, resolutions });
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
