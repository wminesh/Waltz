import { NextRequest, NextResponse } from "next/server";
import {
  deleteEntity,
  listTrashedEntities,
  purgeTrash,
  restoreEntity,
} from "@/lib/db";
import { jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const entities = listTrashedEntities();
    return NextResponse.json({ entities });
  } catch (err) {
    return jsonError(err, "Failed to load trash", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const id = typeof body?.id === "string" ? body.id : "";
    const action = body?.action === "purge" ? "purge" : "restore";
    if (!id) {
      return NextResponse.json({ error: "Missing entity id" }, { status: 400 });
    }

    if (action === "purge") {
      // Only allow permanently purging entities that are currently in Trash
      const ok = deleteEntity(id, { permanent: true, requireTrashed: true });
      if (!ok) {
        return NextResponse.json(
          { error: "Not found in trash" },
          { status: 404 }
        );
      }
      return NextResponse.json({ ok: true, action: "purge" });
    }

    const restored = restoreEntity(id);
    if (!restored) {
      return NextResponse.json(
        { error: "Not found in trash" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, action: "restore", entity: restored });
  } catch (err) {
    return jsonError(err, "Trash operation failed", 400);
  }
}

export async function DELETE() {
  try {
    const purged = purgeTrash();
    return NextResponse.json({ ok: true, purged });
  } catch (err) {
    return jsonError(err, "Failed to empty trash", 500);
  }
}
