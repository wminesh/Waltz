import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { exportAllJson, exportAllMarkdown } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const format = req.nextUrl.searchParams.get("format");
  const dateStr = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    const payload = exportAllJson();
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="waltz-second-brain-${dateStr}.json"`,
      },
    });
  }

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
}
