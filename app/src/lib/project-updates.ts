import type {
  Entity,
  EntityMeta,
  EntityType,
  ProjectFieldChange,
  ProjectHorizon,
  ProjectUpdateEntry,
  ProjectUpdateTag,
} from "./types";

export const MOVEMENT_COALESCE_WINDOW_MS = 2 * 60 * 1000;

export const PROJECT_UPDATE_TAGS: Array<{
  value: ProjectUpdateTag;
  label: string;
}> = [
  { value: "", label: "Update" },
  { value: "progress", label: "Progress" },
  { value: "milestone", label: "Milestone" },
  { value: "blocker", label: "Blocker" },
  { value: "scope_change", label: "Scope Change" },
];

const TRACKED_FIELDS: Array<ProjectFieldChange["field"]> = [
  "status",
  "horizon",
  "quarter",
  "owner",
  "parentProjectId",
];

function createUpdateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `upd-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `upd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface ProjectSnapshot {
  type: EntityType;
  status: string;
  horizon: ProjectHorizon | string;
  quarter: string;
  meta: EntityMeta;
}

function getFieldValue(
  snap: ProjectSnapshot,
  field: ProjectFieldChange["field"]
): string {
  switch (field) {
    case "status":
      return (snap.status || "").trim();
    case "horizon":
      return (snap.horizon || "").trim();
    case "quarter":
      return (snap.quarter || "").trim();
    case "owner":
      return (snap.meta.owner || "").trim();
    case "parentProjectId":
      return (snap.meta.parentProjectId || "").trim();
  }
}

export function detectProjectFieldChanges(
  prev: ProjectSnapshot,
  next: ProjectSnapshot
): ProjectFieldChange[] {
  const changes: ProjectFieldChange[] = [];
  for (const field of TRACKED_FIELDS) {
    const from = getFieldValue(prev, field);
    const to = getFieldValue(next, field);
    if (from !== to) {
      changes.push({ field, from, to });
    }
  }
  return changes;
}

/**
 * Automatically log or coalesce project field movements into `next.meta.updates`.
 * Returns the updated `ProjectUpdateEntry[]` array (or undefined if unchanged and empty).
 */
export function applyProjectMovementTracking(
  prev: ProjectSnapshot,
  next: ProjectSnapshot,
  nowIso: string = new Date().toISOString()
): ProjectUpdateEntry[] | undefined {
  if (prev.type !== "project" || next.type !== "project") {
    return next.meta.updates;
  }

  const changes = detectProjectFieldChanges(prev, next);
  const existing = Array.isArray(next.meta.updates)
    ? next.meta.updates.map((u) => ({
        ...u,
        changes: u.changes ? u.changes.map((c) => ({ ...c })) : undefined,
      }))
    : [];

  if (changes.length === 0) {
    return existing.length > 0 ? existing : undefined;
  }

  const nowMs = Date.parse(nowIso);
  const nowDate = nowIso.slice(0, 10);

  // Find the most recent unedited automatic movement within the coalesce window
  let coalesceIdx = -1;
  let newestMs = -Infinity;
  for (let i = 0; i < existing.length; i++) {
    const entry = existing[i];
    if (entry.kind !== "movement" || entry.updated_at) continue;
    const entryMs = Date.parse(entry.created_at);
    if (
      Number.isFinite(entryMs) &&
      nowMs - entryMs >= 0 &&
      nowMs - entryMs <= MOVEMENT_COALESCE_WINDOW_MS &&
      entryMs > newestMs
    ) {
      newestMs = entryMs;
      coalesceIdx = i;
    }
  }

  if (coalesceIdx !== -1) {
    const target = existing[coalesceIdx];
    const changeMap = new Map<ProjectFieldChange["field"], ProjectFieldChange>();
    for (const c of target.changes || []) {
      changeMap.set(c.field, { ...c });
    }
    for (const c of changes) {
      const prior = changeMap.get(c.field);
      if (prior) {
        prior.to = c.to;
        if (prior.from === prior.to) {
          changeMap.delete(c.field);
        }
      } else {
        changeMap.set(c.field, { ...c });
      }
    }
    const mergedChanges = Array.from(changeMap.values());
    if (mergedChanges.length === 0 && !target.body.trim()) {
      existing.splice(coalesceIdx, 1);
    } else {
      existing[coalesceIdx] = {
        ...target,
        date: nowDate,
        created_at: nowIso,
        changes: mergedChanges,
      };
    }
    return existing.length > 0 ? existing : undefined;
  }

  const newEntry: ProjectUpdateEntry = {
    id: createUpdateId(),
    kind: "movement",
    date: nowDate,
    created_at: nowIso,
    body: "",
    changes,
  };

  return [newEntry, ...existing];
}

export function sortProjectUpdates(
  updates: ProjectUpdateEntry[] | undefined
): ProjectUpdateEntry[] {
  if (!Array.isArray(updates) || updates.length === 0) return [];
  return [...updates].sort((a, b) => {
    const dateCmp = (b.date || "").localeCompare(a.date || "");
    if (dateCmp !== 0) return dateCmp;
    return (b.created_at || "").localeCompare(a.created_at || "");
  });
}

export function formatFieldLabel(field: ProjectFieldChange["field"]): string {
  switch (field) {
    case "status":
      return "Status";
    case "horizon":
      return "Horizon";
    case "quarter":
      return "Quarter";
    case "owner":
      return "Owner";
    case "parentProjectId":
      return "Parent Project";
  }
}

const STATUS_LABELS: Record<string, string> = {
  idea: "Idea",
  planned: "Planned",
  in_progress: "In Progress",
  blocked: "Blocked",
  shipped: "Shipped",
};

const HORIZON_LABELS: Record<string, string> = {
  now: "Now",
  next: "Next",
  later: "Later",
};

export function formatFieldValue(
  field: ProjectFieldChange["field"],
  value: string,
  projectsById?: Map<string, Entity>
): string {
  const trimmed = (value || "").trim();
  if (!trimmed) {
    if (field === "quarter") return "Unscheduled";
    if (field === "owner") return "Unassigned";
    return "None";
  }
  if (field === "status") {
    return STATUS_LABELS[trimmed] || trimmed;
  }
  if (field === "horizon") {
    return HORIZON_LABELS[trimmed] || trimmed;
  }
  if (field === "parentProjectId") {
    return projectsById?.get(trimmed)?.title || trimmed;
  }
  return trimmed;
}
