import type Database from "better-sqlite3";
import type {
  Entity,
  EntityMeta,
  EntityType,
  ProjectHorizon,
  TaskItem,
} from "../types";

export const VALID_ENTITY_TYPES = new Set<EntityType>([
  "capture",
  "project",
  "meeting",
  "decision",
  "stakeholder",
  "note",
]);

export const VALID_TASK_PRIORITIES = new Set<"low" | "medium" | "high">([
  "low",
  "medium",
  "high",
]);

export const VALID_PROJECT_HORIZONS = new Set<ProjectHorizon>([
  "now",
  "next",
  "later",
  "",
]);

export function rowToEntity(
  row: Record<string, unknown>,
  tags: string[] = []
): Entity {
  let meta: EntityMeta = {};
  try {
    const parsed = JSON.parse((row.meta as string) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      meta = parsed as EntityMeta;
    }
  } catch {
    meta = {};
  }
  return {
    id: row.id as string,
    type: row.type as EntityType,
    title: row.title as string,
    body: (row.body as string) || "",
    status: (row.status as string) || "",
    horizon: ((row.horizon as string) || "") as ProjectHorizon,
    quarter: (row.quarter as string) || "",
    meta,
    is_sample: Number(row.is_sample || 0),
    deleted_at: (row.deleted_at as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    tags,
  };
}

export function rowToTask(r: Record<string, unknown>): TaskItem {
  return {
    id: r.id as string,
    title: r.title as string,
    done: Boolean(r.done),
    source_entity_id: (r.source_entity_id as string) || null,
    source_entity_title: (r.source_entity_title as string) || null,
    source_entity_type: (r.source_entity_type as EntityType) || null,
    source_line_index:
      r.source_line_index !== null && r.source_line_index !== undefined
        ? Number(r.source_line_index)
        : null,
    project_id: (r.project_id as string) || null,
    project_title: (r.project_title as string) || null,
    assignee: (r.assignee as string) || "",
    due_date: (r.due_date as string) || "",
    priority: ((r.priority as string) || "medium") as "low" | "medium" | "high",
    is_sample: Number(r.is_sample || 0),
    archived_at: (r.archived_at as string) || null,
    created_at: r.created_at as string,
    updated_at: r.updated_at as string,
  };
}

export function getTagsMap(db: Database.Database): Map<string, string[]> {
  const rows = db
    .prepare("SELECT entity_id, tag FROM tags ORDER BY tag ASC")
    .all() as Array<{ entity_id: string; tag: string }>;
  const map = new Map<string, string[]>();
  for (const r of rows) {
    const arr = map.get(r.entity_id) || [];
    arr.push(r.tag);
    map.set(r.entity_id, arr);
  }
  return map;
}

/**
 * Merge a partial metadata patch into existing metadata.
 * Keys explicitly set to `null` or `undefined` in `patch` are removed.
 */
export function mergeMetaPatch(
  existing: EntityMeta,
  patch: Record<string, unknown>
): EntityMeta {
  const next: Record<string, unknown> = { ...existing };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined) {
      delete next[key];
    } else {
      next[key] = value;
    }
  }
  return next as EntityMeta;
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, "\\$&");
}

/**
 * Matches a candidate name/assignee string against a canonical person name
 * using exact match or whole-word first-name matching (avoiding false positives
 * from short 1-2 character substrings like "in", "ad", "al").
 */
export function matchesPersonName(
  candidate: string | null | undefined,
  canonicalName: string
): boolean {
  const cand = (candidate || "").replace(/^\[\[|\]\]$/g, "").trim().toLowerCase();
  const target = canonicalName.trim().toLowerCase();
  if (!cand || !target) return false;
  if (cand === target) return true;

  const targetTokens = target.split(/\s+/).filter(Boolean);
  const candTokens = cand.split(/\s+/).filter(Boolean);

  // Candidate contains full canonical name as whole words (e.g. "Minesh Wadhwa (PM)")
  if (targetTokens.length > 0) {
    const targetRe = new RegExp(`\\b${escapeRegExp(target)}\\b`, "i");
    if (targetRe.test(cand)) return true;
  }

  // Single-word candidate matching canonical first name (min 3 chars to avoid initials)
  if (
    candTokens.length === 1 &&
    cand.length >= 3 &&
    targetTokens.length > 0 &&
    cand === targetTokens[0]
  ) {
    return true;
  }

  // Single-word canonical name matching candidate's first name (min 3 chars)
  if (
    targetTokens.length === 1 &&
    target.length >= 3 &&
    candTokens.length > 0 &&
    target === candTokens[0]
  ) {
    return true;
  }

  return false;
}

/**
 * Rewrites `[[Source]]` and `[[Source|Alias]]` wiki-links to point to `targetTitle`
 * while preserving any `|Alias` display text.
 */
export function rewriteWikiLinks(
  text: string,
  sourceTitle: string,
  targetTitle: string
): { next: string; changed: boolean } {
  const re = new RegExp(
    `\\[\\[${escapeRegExp(sourceTitle.trim())}(\\|[^[\\]]+)?\\]\\]`,
    "gi"
  );
  let changed = false;
  const next = text.replace(re, (_match, alias?: string) => {
    changed = true;
    return `[[${targetTitle}${alias || ""}]]`;
  });
  return { next, changed };
}

/**
 * Replaces occurrences of `sourceLower` inside an array of person/tag names
 * with `targetTitle`, deduplicating case-insensitively.
 */
export function remapNameArray(
  list: string[] | undefined,
  sourceLower: string,
  targetTitle: string
): { next: string[]; changed: boolean } {
  if (!Array.isArray(list) || list.length === 0) {
    return { next: list || [], changed: false };
  }
  const seen = new Set<string>();
  const next: string[] = [];
  let changed = false;

  for (const raw of list) {
    const cleaned = raw.replace(/^\[\[|\]\]$/g, "").trim();
    const cleanedLower = cleaned.toLowerCase();
    const mapped = cleanedLower === sourceLower ? targetTitle : raw.trim();
    if (cleanedLower === sourceLower) changed = true;

    const dedupeKey = mapped.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase();
    if (dedupeKey && !seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      next.push(mapped);
    } else if (seen.has(dedupeKey)) {
      changed = true;
    }
  }

  return { next, changed };
}
