import type { Entity, TaskItem } from "./types";

export const CURRENT_USER_NAME = "Minesh Wadhwa";

const NORMALIZED_ME = CURRENT_USER_NAME.toLowerCase();

/**
 * Check whether an assignee or name string refers to the current user.
 */
export function matchesCurrentUser(value?: string | null): boolean {
  const v = (value || "").trim().toLowerCase();
  if (!v) return false;
  if (v === "me" || v === "self") return true;
  return v === NORMALIZED_ME || v.includes(NORMALIZED_ME) || NORMALIZED_ME.includes(v);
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

  const text = `${entity.body || ""}\n${entity.meta.decision || ""}\n${entity.meta.context || ""}`.toLowerCase();
  if (text.includes("minesh")) return true;

  if (relatedProjectIds) {
    if (relatedProjectIds.has(entity.id)) return true;
    if (entity.meta.projectId && relatedProjectIds.has(entity.meta.projectId)) {
      return true;
    }
  }

  return false;
}
