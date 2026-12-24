import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { exportAllMarkdown } from "@/lib/db";
import { buildJsonExportResponse, jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const format = req.nextUrl.searchParams.get("format");
    if (format === "json") {
      return buildJsonExportResponse();
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    const files = exportAllMarkdown();
    const zip = new JSZip();

    for (const file of files) {
      zip.file(file.path, file.content);
    }

    const buffer = await zip.generateAsync({ type: "nodebuffer" });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="waltz-second-brain-${dateStr}.zip"`,
      },
    });
  } catch (err) {
    return jsonError(err, "Failed to export workspace", 500);
  }
}
