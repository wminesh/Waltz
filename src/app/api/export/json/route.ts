import { NextResponse } from "next/server";
import { exportAllJson } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const payload = exportAllJson();
  const dateStr = new Date().toISOString().slice(0, 10);

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="waltz-second-brain-${dateStr}.json"`,
    },
  });
}
