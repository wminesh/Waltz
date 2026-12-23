import { NextRequest, NextResponse } from "next/server";
import {
  deleteEntity,
  listTrashedEntities,
  purgeTrash,
  restoreEntity,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const entities = listTrashedEntities();
  return NextResponse.json({ entities });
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
      const ok = deleteEntity(id, { permanent: true });
      if (!ok) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, action: "purge" });
    }

    const restored = restoreEntity(id);
    if (!restored) {
      return NextResponse.json({ error: "Not found in trash" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, action: "restore", entity: restored });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Trash operation failed" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const purged = purgeTrash();
  return NextResponse.json({ ok: true, purged });
}
