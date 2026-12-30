import crypto from "node:crypto";
import type {
  Entity,
  EntityType,
  ImportEntityResolution,
  ImportPreviewEntity,
  ImportPreviewResult,
  ImportPreviewTask,
  TaskItem,
} from "../types";
import { getDb } from "./connection";
import { getAllTags, listEntities } from "./entities";
import { VALID_ENTITY_TYPES } from "./helpers";
import { reindexEntity } from "./indexing";
import { listTasks } from "./tasks";

export interface JsonImportPayload {
  version?: number;
  exported_at?: string;
  entities: Entity[];
  tasks?: TaskItem[];
  links?: Array<{
    source_id: string;
    target_id: string;
    target_title?: string;
    context_snippet?: string;
  }>;
}

function escapeYamlString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
}

export function exportAllMarkdown(): Array<{ path: string; content: string }> {
  const entities = listEntities();
  const tasks = listTasks({ includeArchived: true });
  const files: Array<{ path: string; content: string }> = [];
  const usedPaths = new Set<string>();

  const folderMap: Record<EntityType, string> = {
    capture: "inbox",
    project: "projects",
    meeting: "meetings",
    decision: "decisions",
    stakeholder: "stakeholders",
    note: "notes",
  };

  for (const e of entities) {
    const baseSlug =
      e.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || e.id;

    let candidatePath = `${folderMap[e.type]}/${baseSlug}.md`;
    let suffix = 2;
    while (usedPaths.has(candidatePath)) {
      candidatePath = `${folderMap[e.type]}/${baseSlug}-${suffix}.md`;
      suffix++;
    }
    usedPaths.add(candidatePath);

    const frontmatter = [
      "---",
      `id: ${e.id}`,
      `type: ${e.type}`,
      `title: "${escapeYamlString(e.title)}"`,
      e.status ? `status: ${e.status}` : null,
      e.horizon ? `horizon: ${e.horizon}` : null,
      e.quarter ? `quarter: "${escapeYamlString(e.quarter)}"` : null,
      e.tags && e.tags.length > 0 ? `tags: [${e.tags.join(", ")}]` : null,
      `updated_at: ${e.updated_at}`,
      "---",
      "",
    ]
      .filter((line) => line !== null)
      .join("\n");

    files.push({
      path: candidatePath,
      content: `${frontmatter}# ${e.title}\n\n${e.body}\n`,
    });
  }

  const activeTasks = tasks.filter((t) => !t.archived_at);
  const archivedTasks = tasks.filter((t) => Boolean(t.archived_at));
  const formatTaskLine = (t: TaskItem) =>
    `- [${t.done ? "x" : " "}] ${t.title}${t.assignee ? ` (@${t.assignee})` : ""}${t.due_date ? ` (due ${t.due_date})` : ""}${t.project_title ? ` — [[${t.project_title}]]` : ""}`;

  const taskLines: string[] = [
    "# Action Items",
    "",
    ...activeTasks.map(formatTaskLine),
  ];
  if (archivedTasks.length > 0) {
    taskLines.push("", "## Archived", "", ...archivedTasks.map(formatTaskLine));
  }
  taskLines.push("");
  files.push({ path: "tasks.md", content: taskLines.join("\n") });

  return files;
}

export function exportAllJson(): {
  version: number;
  exported_at: string;
  counts: {
    entities: number;
    tasks: number;
    links: number;
    tags: number;
  };
  entities: Entity[];
  tasks: TaskItem[];
  links: Array<{
    source_id: string;
    target_id: string;
    target_title: string;
    context_snippet: string;
  }>;
  tags: Array<{ tag: string; count: number }>;
} {
  const db = getDb();
  const entities = listEntities();
  const tasks = listTasks({ includeArchived: true });
  // Only export links between active (non-deleted) entities
  const links = db
    .prepare(
      `SELECT l.source_id, l.target_id, l.target_title, l.context_snippet
       FROM links l
       JOIN entities s ON s.id = l.source_id AND s.deleted_at IS NULL
       JOIN entities t ON t.id = l.target_id AND t.deleted_at IS NULL
       ORDER BY l.source_id ASC, l.target_id ASC`
    )
    .all() as Array<{
    source_id: string;
    target_id: string;
    target_title: string;
    context_snippet: string;
  }>;
  const tags = getAllTags();

  return {
    version: 1,
    exported_at: new Date().toISOString(),
    counts: {
      entities: entities.length,
      tasks: tasks.length,
      links: links.length,
      tags: tags.length,
    },
    entities,
    tasks,
    links,
    tags,
  };
}

export function previewJsonImport(
  payload: JsonImportPayload
): ImportPreviewResult {
  if (
    !payload ||
    typeof payload !== "object" ||
    !Array.isArray(payload.entities)
  ) {
    throw new Error("Invalid Waltz JSON: missing entities array.");
  }

  const db = getDb();
  const existingRows = db
    .prepare("SELECT id, type, title FROM entities WHERE deleted_at IS NULL")
    .all() as Array<{ id: string; type: EntityType; title: string }>;

  const existingById = new Map(existingRows.map((r) => [r.id, r]));
  const existingByTypeTitle = new Map<string, { id: string; title: string }>();
  for (const r of existingRows) {
    existingByTypeTitle.set(`${r.type}::${r.title.trim().toLowerCase()}`, {
      id: r.id,
      title: r.title,
    });
  }

  const existingTaskIds = new Set(
    (db.prepare("SELECT id FROM tasks").all() as Array<{ id: string }>).map(
      (r) => r.id
    )
  );

  let newEntities = 0;
  let updateIdEntities = 0;
  let duplicateTitleEntities = 0;

  const entities: ImportPreviewEntity[] = payload.entities.map((e) => {
    const byId = existingById.get(e.id);
    if (byId) {
      updateIdEntities += 1;
      return {
        incomingId: e.id,
        type: e.type,
        title: e.title,
        matchStatus: "update_id",
        matchedEntityId: byId.id,
        matchedEntityTitle: byId.title,
        defaultResolution: "merge",
      };
    }

    const byTitle = existingByTypeTitle.get(
      `${e.type}::${(e.title || "").trim().toLowerCase()}`
    );
    if (byTitle) {
      duplicateTitleEntities += 1;
      return {
        incomingId: e.id,
        type: e.type,
        title: e.title,
        matchStatus: "duplicate_title",
        matchedEntityId: byTitle.id,
        matchedEntityTitle: byTitle.title,
        defaultResolution: "merge",
      };
    }

    newEntities += 1;
    return {
      incomingId: e.id,
      type: e.type,
      title: e.title,
      matchStatus: "new",
      defaultResolution: "merge",
    };
  });

  const tasksInput = Array.isArray(payload.tasks) ? payload.tasks : [];
  let newTasks = 0;
  let updateTasks = 0;
  const tasks: ImportPreviewTask[] = tasksInput.map((t) => {
    if (existingTaskIds.has(t.id)) {
      updateTasks += 1;
      return { incomingId: t.id, title: t.title, matchStatus: "update_id" };
    }
    newTasks += 1;
    return { incomingId: t.id, title: t.title, matchStatus: "new" };
  });

  return {
    entities,
    tasks,
    counts: {
      newEntities,
      updateIdEntities,
      duplicateTitleEntities,
      newTasks,
      updateTasks,
    },
  };
}

export function importAllJson(
  payload: JsonImportPayload,
  options?: {
    mode?: "merge" | "replace";
    resolutions?: Record<string, ImportEntityResolution>;
  }
): {
  entitiesImported: number;
  tasksImported: number;
  mode: "merge" | "replace";
} {
  if (
    !payload ||
    typeof payload !== "object" ||
    !Array.isArray(payload.entities)
  ) {
    throw new Error("Invalid Waltz JSON: missing entities array.");
  }

  const mode = options?.mode === "replace" ? "replace" : "merge";
  const resolutions = options?.resolutions || {};
  const tasksInput = Array.isArray(payload.tasks) ? payload.tasks : [];
  const linksInput = Array.isArray(payload.links) ? payload.links : [];
  const now = new Date().toISOString();

  for (const e of payload.entities) {
    if (!e || typeof e.id !== "string" || !e.id.trim()) {
      throw new Error("Invalid entity in JSON: missing id.");
    }
    if (!VALID_ENTITY_TYPES.has(e.type)) {
      throw new Error(`Invalid entity type "${String(e.type)}" for ${e.id}.`);
    }
    if (typeof e.title !== "string") {
      throw new Error(`Invalid entity title for ${e.id}.`);
    }
  }

  for (const t of tasksInput) {
    if (
      !t ||
      typeof t.id !== "string" ||
      !t.id.trim() ||
      typeof t.title !== "string"
    ) {
      throw new Error("Invalid task in JSON: missing id or title.");
    }
  }

  const db = getDb();
  let entitiesImported = 0;

  const run = db.transaction(() => {
    if (mode === "replace") {
      db.prepare("DELETE FROM tasks").run();
      db.prepare("DELETE FROM links").run();
      db.prepare("DELETE FROM tags").run();
      db.prepare("DELETE FROM entities_fts").run();
      db.prepare("DELETE FROM entities").run();
    }

    const existingRows = db
      .prepare("SELECT id, type, title FROM entities WHERE deleted_at IS NULL")
      .all() as Array<{ id: string; type: EntityType; title: string }>;
    const existingById = new Set(existingRows.map((r) => r.id));
    const existingByTypeTitle = new Map<string, string>();
    for (const r of existingRows) {
      existingByTypeTitle.set(
        `${r.type}::${r.title.trim().toLowerCase()}`,
        r.id
      );
    }

    const idMap = new Map<string, string>();
    const copiedIncomingIds = new Set<string>();
    const entitiesToWrite: Array<{
      targetId: string;
      entity: (typeof payload.entities)[number];
    }> = [];

    for (const e of payload.entities) {
      if (mode === "replace") {
        idMap.set(e.id, e.id);
        entitiesToWrite.push({ targetId: e.id, entity: e });
        continue;
      }

      const res = resolutions[e.id];
      const matchedId = existingById.has(e.id)
        ? e.id
        : existingByTypeTitle.get(
            `${e.type}::${(e.title || "").trim().toLowerCase()}`
          );

      if (res === "skip") {
        if (matchedId) idMap.set(e.id, matchedId);
        continue;
      }

      if (res === "copy") {
        const copyId = crypto.randomUUID();
        idMap.set(e.id, copyId);
        copiedIncomingIds.add(e.id);
        entitiesToWrite.push({ targetId: copyId, entity: e });
        continue;
      }

      const targetId = matchedId || e.id;
      idMap.set(e.id, targetId);
      entitiesToWrite.push({ targetId, entity: e });
    }

    const upsertEntity = db.prepare(`
      INSERT INTO entities (
        id, type, title, body, status, horizon, quarter, meta, is_sample, deleted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type = excluded.type,
        title = excluded.title,
        body = excluded.body,
        status = excluded.status,
        horizon = excluded.horizon,
        quarter = excluded.quarter,
        meta = excluded.meta,
        is_sample = excluded.is_sample,
        deleted_at = NULL,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at
    `);

    for (const { targetId, entity: e } of entitiesToWrite) {
      const nextMeta = { ...(e.meta || {}) };
      if (nextMeta.projectId && idMap.has(nextMeta.projectId)) {
        nextMeta.projectId = idMap.get(nextMeta.projectId);
      }
      if (nextMeta.parentProjectId && idMap.has(nextMeta.parentProjectId)) {
        nextMeta.parentProjectId = idMap.get(nextMeta.parentProjectId);
      }
      if (nextMeta.meetingId && idMap.has(nextMeta.meetingId)) {
        nextMeta.meetingId = idMap.get(nextMeta.meetingId);
      }

      upsertEntity.run(
        targetId,
        e.type,
        e.title,
        e.body || "",
        e.status || "",
        e.horizon || "",
        e.quarter || "",
        JSON.stringify(nextMeta),
        Number(e.is_sample || 0),
        e.created_at || now,
        e.updated_at || now
      );
      entitiesImported += 1;
    }

    const entityRows = db
      .prepare("SELECT id, type, meta FROM entities WHERE deleted_at IS NULL")
      .all() as Array<{ id: string; type: string; meta: string }>;
    const existingEntityIds = new Set(entityRows.map((r) => r.id));
    const entityTypeById = new Map(entityRows.map((r) => [r.id, r.type]));
    const decisionProjectById = new Map<string, string>();
    for (const r of entityRows) {
      if (r.type !== "decision") continue;
      try {
        const m = JSON.parse(r.meta || "{}") as { projectId?: string };
        if (m.projectId && existingEntityIds.has(m.projectId)) {
          decisionProjectById.set(r.id, m.projectId);
        }
      } catch {
        // Ignore malformed meta JSON
      }
    }

    const existingTaskIds = new Set(
      (db.prepare("SELECT id FROM tasks").all() as Array<{ id: string }>).map(
        (r) => r.id
      )
    );

    const upsertTask = db.prepare(`
      INSERT INTO tasks (
        id, title, done, source_entity_id, source_line_index, project_id, assignee, due_date, priority, is_sample, archived_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        done = excluded.done,
        source_entity_id = excluded.source_entity_id,
        source_line_index = excluded.source_line_index,
        project_id = excluded.project_id,
        assignee = excluded.assignee,
        due_date = excluded.due_date,
        priority = excluded.priority,
        is_sample = excluded.is_sample,
        archived_at = excluded.archived_at,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at
    `);

    const sourceEntityIdsWithExplicitTasks = new Set<string>();

    for (const t of tasksInput) {
      const sourceWasCopied = Boolean(
        t.source_entity_id && copiedIncomingIds.has(t.source_entity_id)
      );
      const projectWasCopied = Boolean(
        t.project_id && copiedIncomingIds.has(t.project_id)
      );
      const mappedSource = t.source_entity_id
        ? idMap.get(t.source_entity_id) || t.source_entity_id
        : null;
      const mappedProject = t.project_id
        ? idMap.get(t.project_id) || t.project_id
        : null;
      const sourceType = mappedSource
        ? entityTypeById.get(mappedSource)
        : undefined;
      const sourceId =
        mappedSource && sourceType && sourceType !== "decision"
          ? mappedSource
          : null;
      let projectId =
        mappedProject && existingEntityIds.has(mappedProject)
          ? mappedProject
          : null;
      if (!projectId && mappedSource && sourceType === "decision") {
        projectId = decisionProjectById.get(mappedSource) || null;
      }

      // Avoid stealing an existing task row if its parent entity was imported as a "copy"
      const targetTaskId =
        (sourceWasCopied || projectWasCopied) && existingTaskIds.has(t.id)
          ? crypto.randomUUID()
          : t.id;

      if (sourceId) {
        sourceEntityIdsWithExplicitTasks.add(sourceId);
      }

      upsertTask.run(
        targetTaskId,
        t.title,
        t.done ? 1 : 0,
        sourceId,
        t.source_line_index ?? null,
        projectId,
        t.assignee || "",
        t.due_date || "",
        t.priority || "medium",
        Number(t.is_sample || 0),
        t.archived_at ?? null,
        t.created_at || now,
        t.updated_at || now
      );
    }

    for (const { targetId, entity: e } of entitiesToWrite) {
      // Skip markdown task sync when explicit tasks were imported for this entity
      // (preserves exact exported updated_at, archived_at, and edited titles)
      reindexEntity(db, targetId, {
        extraTags: Array.isArray(e.tags) ? e.tags : undefined,
        skipTaskSync: sourceEntityIdsWithExplicitTasks.has(targetId),
      });
    }

    const insertLink = db.prepare(`
      INSERT OR IGNORE INTO links (source_id, target_id, target_title, context_snippet)
      VALUES (?, ?, ?, ?)
    `);
    for (const l of linksInput) {
      const src = l?.source_id ? idMap.get(l.source_id) || l.source_id : "";
      const tgt = l?.target_id ? idMap.get(l.target_id) || l.target_id : "";
      if (
        l &&
        existingEntityIds.has(src) &&
        existingEntityIds.has(tgt) &&
        src !== tgt
      ) {
        insertLink.run(
          src,
          tgt,
          l.target_title || "",
          l.context_snippet || ""
        );
      }
    }
  });

  run();

  return {
    entitiesImported,
    tasksImported: tasksInput.length,
    mode,
  };
}
