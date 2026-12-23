import { NextResponse } from "next/server";
import {
  exportAllJson,
  VALID_ENTITY_TYPES,
  VALID_PROJECT_HORIZONS,
  VALID_TASK_PRIORITIES,
} from "./db";
import type { EntityType, ProjectHorizon } from "./types";

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

export function parseEntityType(v: unknown): EntityType | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim() as EntityType;
  return VALID_ENTITY_TYPES.has(trimmed) ? trimmed : null;
}

export function parseHorizon(v: unknown): ProjectHorizon | null {
  if (typeof v !== "string") return null;
  return VALID_PROJECT_HORIZONS.has(v as ProjectHorizon)
    ? (v as ProjectHorizon)
    : null;
}

export function parseTaskPriority(
  v: unknown
): "low" | "medium" | "high" | null {
  if (typeof v !== "string") return null;
  const lower = v.toLowerCase() as "low" | "medium" | "high";
  return VALID_TASK_PRIORITIES.has(lower) ? lower : null;
}

export function jsonError(err: unknown, fallback: string, status = 500) {
  return NextResponse.json(
    { error: err instanceof Error ? err.message : fallback },
    { status }
  );
}

export function buildJsonExportResponse() {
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
