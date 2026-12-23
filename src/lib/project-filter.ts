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
 */
export function groupProjectsWithSlices(
  projects: Entity[]
): GroupedProjectOption[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const slicesByParent = new Map<string, Entity[]>();
  const topLevel: Entity[] = [];

  for (const p of projects) {
    const parentId = p.meta.parentProjectId;
    if (parentId && byId.has(parentId) && parentId !== p.id) {
      const list = slicesByParent.get(parentId) || [];
      list.push(p);
      slicesByParent.set(parentId, list);
    } else {
      topLevel.push(p);
    }
  }

  const out: GroupedProjectOption[] = [];
  for (const parent of topLevel) {
    out.push({ project: parent, isSlice: false });
    const slices = slicesByParent.get(parent.id) || [];
    for (const slice of slices) {
      out.push({
        project: slice,
        isSlice: true,
        parentTitle: parent.title,
      });
    }
  }
  return out;
}

/**
 * Matches an item's `projectId` against the selected filter value:
 * - `""` matches everything
 * - `"__none__"` matches items without a project
 * - A parent project ID matches items linked to that parent OR any of its slices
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

  const itemProj = projects.find((p) => p.id === itemProjectId);
  return itemProj?.meta.parentProjectId === filterValue;
}
