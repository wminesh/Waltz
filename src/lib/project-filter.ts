import type { Entity } from "./types";

export const NO_PROJECT_FILTER = "__none__";

export interface GroupedProjectOption {
  project: Entity;
  isSlice: boolean;
  parentTitle?: string;
}

/**
 * Returns projects ordered with top-level projects first, each followed
 * immediately by its child thin slices (`meta.parentProjectId`).
 * Cycle-safe and handles multi-level nesting without dropping any project.
 */
export function groupProjectsWithSlices(
  projects: Entity[]
): GroupedProjectOption[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const childrenByParent = new Map<string, Entity[]>();
  const topLevel: Entity[] = [];

  for (const p of projects) {
    const parentId = p.meta.parentProjectId;
    if (parentId && byId.has(parentId) && parentId !== p.id) {
      const list = childrenByParent.get(parentId) || [];
      list.push(p);
      childrenByParent.set(parentId, list);
    } else {
      topLevel.push(p);
    }
  }

  const byTitle = (a: Entity, b: Entity) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" });

  topLevel.sort(byTitle);
  for (const list of childrenByParent.values()) {
    list.sort(byTitle);
  }

  const out: GroupedProjectOption[] = [];
  const visited = new Set<string>();

  const appendTree = (
    proj: Entity,
    isSlice: boolean,
    parentTitle?: string
  ) => {
    if (visited.has(proj.id)) return;
    visited.add(proj.id);
    out.push({ project: proj, isSlice, parentTitle });
    const children = childrenByParent.get(proj.id) || [];
    for (const child of children) {
      appendTree(child, true, proj.title);
    }
  };

  for (const root of topLevel) {
    appendTree(root, false);
  }

  // Fallback for any disconnected cycles so no project is ever dropped
  const remaining = projects.filter((p) => !visited.has(p.id)).sort(byTitle);
  for (const p of remaining) {
    if (!visited.has(p.id)) {
      appendTree(p, false);
    }
  }

  return out;
}

/**
 * Matches an item's `projectId` against the selected filter value:
 * - `""` matches everything
 * - `"__none__"` matches items without a project
 * - A parent project ID matches items linked to that parent OR any descendant slice
 * - A slice project ID matches items linked specifically to that slice
 */
export function matchesProjectFilter(
  itemProjectId: string | null | undefined,
  filterValue: string,
  projects: Entity[]
): boolean {
  if (!filterValue) return true;
  if (filterValue === NO_PROJECT_FILTER) {
    return !itemProjectId || !itemProjectId.trim();
  }
  if (!itemProjectId) return false;
  if (itemProjectId === filterValue) return true;

  const byId = new Map(projects.map((p) => [p.id, p]));
  const seen = new Set<string>([itemProjectId]);
  let current = byId.get(itemProjectId);

  while (current?.meta.parentProjectId) {
    const parentId = current.meta.parentProjectId;
    if (parentId === filterValue) return true;
    if (seen.has(parentId)) break;
    seen.add(parentId);
    current = byId.get(parentId);
  }

  return false;
}
