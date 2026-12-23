import type { JsonImportPayload } from "./db";
import type { Entity, EntityMeta, EntityType, TaskItem } from "./types";

const VALID_ENTITY_TYPES = new Set<EntityType>([
  "capture",
  "project",
  "meeting",
  "decision",
  "stakeholder",
  "note",
]);

const GROUP_KEY_TO_TYPE: Array<[string, EntityType]> = [
  ["stakeholders", "stakeholder"],
  ["projects", "project"],
  ["meetings", "meeting"],
  ["decisions", "decision"],
  ["notes", "note"],
  ["captures", "capture"],
  ["inbox", "capture"],
];

const META_KEYS = [
  "owner",
  "summary",
  "parentProjectId",
  "subtitle",
  "date",
  "duration",
  "attendees",
  "keyOutcomes",
  "blockers",
  "risks",
  "dependencies",
  "workingAgreements",
  "optionsDiscussed",
  "traceability",
  "sourceName",
  "context",
  "decision",
  "rationale",
  "projectId",
  "meetingId",
  "externalId",
  "stakeholders",
  "role",
  "team",
  "teamsLink",
  "email",
  "source",
] as const;

function makeId(prefix: string, title: string, idx: number): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
  return `${prefix}-${slug || "item"}-${idx + 1}`;
}

function normalizeEntityItem(
  raw: Record<string, unknown>,
  fallbackType: EntityType | null,
  idx: number,
  now: string
): Entity {
  const rawType = typeof raw.type === "string" ? raw.type.trim().toLowerCase() : "";
  const type: EntityType | null = VALID_ENTITY_TYPES.has(rawType as EntityType)
    ? (rawType as EntityType)
    : fallbackType;

  if (!type) {
    throw new Error(
      `Entity at index ${idx} is missing a valid type (stakeholder, project, meeting, decision, note, capture).`
    );
  }

  const titleCandidate =
    typeof raw.title === "string"
      ? raw.title
      : typeof raw.name === "string"
        ? raw.name
        : typeof raw.subject === "string"
          ? raw.subject
          : "";
  const title = titleCandidate.trim();
  if (!title) {
    throw new Error(`Entity (${type}) at index ${idx} is missing a title/name.`);
  }

  const baseMeta: Record<string, unknown> =
    raw.meta && typeof raw.meta === "object" && !Array.isArray(raw.meta)
      ? { ...(raw.meta as Record<string, unknown>) }
      : {};

  for (const key of META_KEYS) {
    if (raw[key] !== undefined && baseMeta[key] === undefined) {
      baseMeta[key] = raw[key];
    }
  }
  if (
    typeof baseMeta.teamsLink !== "string" &&
    typeof baseMeta.email === "string" &&
    baseMeta.email.trim()
  ) {
    baseMeta.teamsLink = baseMeta.email.trim();
  }

  const id =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id.trim()
      : makeId(type.slice(0, 3), title, idx);

  return {
    id,
    type,
    title,
    body: typeof raw.body === "string" ? raw.body : typeof raw.notes === "string" ? raw.notes : "",
    status: typeof raw.status === "string" ? raw.status : "",
    horizon:
      raw.horizon === "now" || raw.horizon === "next" || raw.horizon === "later"
        ? raw.horizon
        : "",
    quarter: typeof raw.quarter === "string" ? raw.quarter : "",
    meta: baseMeta as EntityMeta,
    is_sample: Number(raw.is_sample || 0),
    created_at: typeof raw.created_at === "string" ? raw.created_at : now,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : now,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === "string")
      : undefined,
  };
}

function normalizeTaskItem(
  raw: Record<string, unknown>,
  idx: number,
  now: string
): TaskItem {
  const titleCandidate =
    typeof raw.title === "string"
      ? raw.title
      : typeof raw.task === "string"
        ? raw.task
        : typeof raw.name === "string"
          ? raw.name
          : "";
  const title = titleCandidate.trim();
  if (!title) {
    throw new Error(`Task at index ${idx} is missing a title.`);
  }

  const id =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id.trim()
      : makeId("task", title, idx);

  const priorityRaw =
    typeof raw.priority === "string" ? raw.priority.toLowerCase() : "medium";
  const priority: "low" | "medium" | "high" =
    priorityRaw === "high" || priorityRaw === "low" ? priorityRaw : "medium";

  return {
    id,
    title,
    done: Boolean(raw.done),
    source_entity_id:
      typeof raw.source_entity_id === "string" ? raw.source_entity_id : null,
    source_line_index:
      typeof raw.source_line_index === "number" ? raw.source_line_index : null,
    project_id: typeof raw.project_id === "string" ? raw.project_id : null,
    assignee:
      typeof raw.assignee === "string"
        ? raw.assignee
        : typeof raw.owner === "string"
          ? raw.owner
          : "",
    due_date:
      typeof raw.due_date === "string"
        ? raw.due_date
        : typeof raw.dueDate === "string"
          ? raw.dueDate
          : "",
    priority,
    is_sample: Number(raw.is_sample || 0),
    archived_at:
      typeof raw.archived_at === "string" ? raw.archived_at : null,
    created_at: typeof raw.created_at === "string" ? raw.created_at : now,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : now,
  };
}

/**
 * Normalizes flexible JSON inputs (full Waltz backups, grouped objects like
 * `{ stakeholders, projects, tasks }`, flat arrays, or single entity objects)
 * into a standard `JsonImportPayload`.
 */
export function normalizeFlexibleJsonPayload(raw: unknown): JsonImportPayload {
  const now = new Date().toISOString();

  if (Array.isArray(raw)) {
    const entities: Entity[] = [];
    const tasks: TaskItem[] = [];
    raw.forEach((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new Error(`Item at index ${idx} must be an object.`);
      }
      const obj = item as Record<string, unknown>;
      if (obj.type === "task") {
        tasks.push(normalizeTaskItem(obj, idx, now));
      } else {
        entities.push(normalizeEntityItem(obj, null, idx, now));
      }
    });
    return { version: 1, entities, tasks };
  }

  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid JSON: expected an object or array.");
  }

  const obj = raw as Record<string, unknown>;

  // 1. Standard Waltz backup shape: { entities: [...], tasks?: [...] }
  if (Array.isArray(obj.entities)) {
    const entities = obj.entities.map((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new Error(`Entity at index ${idx} must be an object.`);
      }
      return normalizeEntityItem(item as Record<string, unknown>, null, idx, now);
    });
    const tasks = Array.isArray(obj.tasks)
      ? obj.tasks.map((t, idx) => {
          if (!t || typeof t !== "object" || Array.isArray(t)) {
            throw new Error(`Task at index ${idx} must be an object.`);
          }
          return normalizeTaskItem(t as Record<string, unknown>, idx, now);
        })
      : [];
    return {
      version: typeof obj.version === "number" ? obj.version : 1,
      exported_at:
        typeof obj.exported_at === "string" ? obj.exported_at : undefined,
      entities,
      tasks,
      links: Array.isArray(obj.links)
        ? (obj.links as JsonImportPayload["links"])
        : undefined,
    };
  }

  // 2. Grouped shape: { stakeholders: [...], projects: [...], tasks: [...], ... }
  const hasGroupedKey =
    GROUP_KEY_TO_TYPE.some(([k]) => Array.isArray(obj[k])) ||
    Array.isArray(obj.tasks);

  if (hasGroupedKey) {
    const entities: Entity[] = [];
    for (const [key, entityType] of GROUP_KEY_TO_TYPE) {
      const list = obj[key];
      if (!Array.isArray(list)) continue;
      list.forEach((item, idx) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error(`Item in "${key}" at index ${idx} must be an object.`);
        }
        entities.push(
          normalizeEntityItem(
            item as Record<string, unknown>,
            entityType,
            entities.length + idx,
            now
          )
        );
      });
    }

    const tasks = Array.isArray(obj.tasks)
      ? obj.tasks.map((t, idx) => {
          if (!t || typeof t !== "object" || Array.isArray(t)) {
            throw new Error(`Task at index ${idx} must be an object.`);
          }
          return normalizeTaskItem(t as Record<string, unknown>, idx, now);
        })
      : [];

    return { version: 1, entities, tasks };
  }

  // 3. Single entity object: { type: "stakeholder", name: "...", ... }
  if (typeof obj.type === "string") {
    if (obj.type === "task") {
      return {
        version: 1,
        entities: [],
        tasks: [normalizeTaskItem(obj, 0, now)],
      };
    }
    return {
      version: 1,
      entities: [normalizeEntityItem(obj, null, 0, now)],
      tasks: [],
    };
  }

  throw new Error(
    "Unrecognized JSON structure. Provide { entities, tasks }, { stakeholders, projects, tasks, ... }, or an array of typed items."
  );
}

/**
 * Best-effort client-side check for whether pasted text is a valid structured JSON import.
 */
export function tryParseFlexibleJson(text: string): JsonImportPayload | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed);
    const normalized = normalizeFlexibleJsonPayload(parsed);
    if (normalized.entities.length === 0 && (normalized.tasks?.length || 0) === 0) {
      return null;
    }
    return normalized;
  } catch {
    return null;
  }
}
