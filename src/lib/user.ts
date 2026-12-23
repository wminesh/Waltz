import type { Entity, TaskItem } from "./types";

export const CURRENT_USER_NAME =
  (typeof process !== "undefined" &&
    process.env?.NEXT_PUBLIC_WALTZ_USER_NAME?.trim()) ||
  "Minesh Wadhwa";

const NORMALIZED_ME = CURRENT_USER_NAME.toLowerCase();
const ME_TOKENS = NORMALIZED_ME.split(/\s+/).filter(Boolean);
const ME_FIRST_NAME = ME_TOKENS[0] || NORMALIZED_ME;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const FULL_NAME_RE = new RegExp(`\\b${escapeRe(NORMALIZED_ME)}\\b`, "i");
const FIRST_NAME_RE =
  ME_FIRST_NAME.length >= 3
    ? new RegExp(`\\b${escapeRe(ME_FIRST_NAME)}\\b`, "i")
    : null;

/**
 * Check whether an assignee or name string refers to the current user.
 * Uses exact match or whole-word first-name match (avoiding short-substring false positives).
 */
export function matchesCurrentUser(value?: string | null): boolean {
  const v = (value || "").replace(/^\[\[|\]\]$/g, "").trim().toLowerCase();
  if (!v) return false;
  if (v === "me" || v === "self") return true;
  if (v === NORMALIZED_ME) return true;
  if (FULL_NAME_RE.test(v)) return true;

  // Allow exact single-word first-name match (min 3 chars)
  const tokens = v.split(/\s+/).filter(Boolean);
  if (
    tokens.length === 1 &&
    ME_FIRST_NAME.length >= 3 &&
    tokens[0] === ME_FIRST_NAME
  ) {
    return true;
  }

  return false;
}

/**
 * Check whether a task belongs on the current user's plate.
 */
export function isTaskOnMyPlate(
  task: TaskItem,
  relatedEntityIds?: Set<string>
): boolean {
  const assignee = (task.assignee || "").trim().toLowerCase();
  if (!assignee || assignee === "me" || assignee === "self") return true;
  if (matchesCurrentUser(assignee)) return true;
  if (relatedEntityIds) {
    if (task.source_entity_id && relatedEntityIds.has(task.source_entity_id)) {
      return true;
    }
    if (task.project_id && relatedEntityIds.has(task.project_id)) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether an entity (project, decision, meeting, etc.) is related to the current user.
 */
export function isEntityRelatedToUser(
  entity: Entity,
  relatedProjectIds?: Set<string>
): boolean {
  if (matchesCurrentUser(entity.meta.owner)) return true;
  if (entity.meta.attendees?.some((a) => matchesCurrentUser(a))) return true;
  if (entity.meta.stakeholders?.some((s) => matchesCurrentUser(s))) return true;
  if (matchesCurrentUser(entity.title)) return true;

  const text = `${entity.body || ""}\n${entity.meta.decision || ""}\n${entity.meta.context || ""}`;
  if (FULL_NAME_RE.test(text) || (FIRST_NAME_RE && FIRST_NAME_RE.test(text))) {
    return true;
  }

  if (relatedProjectIds) {
    if (relatedProjectIds.has(entity.id)) return true;
    if (entity.meta.projectId && relatedProjectIds.has(entity.meta.projectId)) {
      return true;
    }
  }

  return false;
}
