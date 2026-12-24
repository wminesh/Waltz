import { buildJsonExportResponse, jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return buildJsonExportResponse();
  } catch (err) {
    return jsonError(err, "Failed to export workspace JSON", 500);
  }
}
