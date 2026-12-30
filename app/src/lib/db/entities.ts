import crypto from "node:crypto";
import type {
  Entity,
  EntityLink,
  EntityMeta,
  EntityType,
  ProjectHorizon,
} from "../types";
import { getDb } from "./connection";
import { applyProjectMovementTracking } from "../project-updates";
import {
  getTagsMap,
  mergeMetaPatch,
  remapNameArray,
  rewriteWikiLinks,
  rowToEntity,
} from "./helpers";
import { refreshIncomingLinksForEntity, reindexEntity } from "./indexing";

export function listEntities(filters?: {
  type?: EntityType;
  status?: string;
  tag?: string;
}): Entity[] {
  const db = getDb();
  const tagsMap = getTagsMap(db);
  const clauses: string[] = ["e.deleted_at IS NULL"];
  const params: unknown[] = [];

  if (filters?.type) {
    clauses.push("e.type = ?");
    params.push(filters.type);
  }
  if (filters?.status) {
    clauses.push("e.status = ?");
    params.push(filters.status);
  }
  if (filters?.tag) {
    clauses.push(
      "EXISTS (SELECT 1 FROM tags t WHERE t.entity_id = e.id AND t.tag = ?)"
    );
    params.push(filters.tag.toLowerCase());
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(`SELECT e.* FROM entities e ${where} ORDER BY e.updated_at DESC`)
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => rowToEntity(r, tagsMap.get(r.id as string) || []));
}

export function getEntity(
  id: string,
  options?: { includeDeleted?: boolean }
): Entity | null {
  const db = getDb();
  const row = db
    .prepare(
      options?.includeDeleted
        ? "SELECT * FROM entities WHERE id = ?"
        : "SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL"
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const tagRows = db
    .prepare("SELECT tag FROM tags WHERE entity_id = ? ORDER BY tag ASC")
    .all(id) as Array<{ tag: string }>;
  return rowToEntity(
    row,
    tagRows.map((t) => t.tag)
  );
}

export function createEntity(input: {
  id?: string;
  type: EntityType;
  title: string;
  body?: string;
  status?: string;
  horizon?: ProjectHorizon;
  quarter?: string;
  meta?: EntityMeta;
  is_sample?: number;
}): Entity {
  const db = getDb();
  const id = input.id || crypto.randomUUID();
  const now = new Date().toISOString();
  const title = input.title.trim() || "Untitled";
  const defaultStatus =
    input.status !== undefined
      ? input.status
      : input.type === "capture"
        ? "unprocessed"
        : input.type === "project"
          ? "planned"
          : input.type === "decision"
            ? "proposed"
            : "";

  const run = db.transaction(() => {
    db.prepare(
      `INSERT INTO entities (id, type, title, body, status, horizon, quarter, meta, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.type,
      title,
      input.body || "",
      defaultStatus,
      input.horizon || "",
      input.quarter || "",
      JSON.stringify(input.meta || {}),
      input.is_sample || 0,
      now,
      now
    );

    reindexEntity(db, id);
    refreshIncomingLinksForEntity(db, id, title);
  });

  run();
  return getEntity(id)!;
}

export function updateEntity(
  id: string,
  patch: Partial<{
    type: EntityType;
    title: string;
    body: string;
    status: string;
    horizon: ProjectHorizon;
    quarter: string;
    meta: EntityMeta;
  }>
): Entity | null {
  const db = getDb();
  const existing = getEntity(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextType = patch.type ?? existing.type;
  const nextTitle =
    patch.title !== undefined
      ? patch.title.trim() || "Untitled"
      : existing.title;
  const nextBody = patch.body ?? existing.body;
  const nextStatus = patch.status ?? existing.status;
  const nextHorizon = patch.horizon ?? existing.horizon;
  const nextQuarter = patch.quarter ?? existing.quarter;
  const mergedMeta =
    patch.meta !== undefined
      ? mergeMetaPatch(existing.meta, patch.meta as Record<string, unknown>)
      : existing.meta;

  const trackedUpdates = applyProjectMovementTracking(
    existing,
    {
      type: nextType,
      status: nextStatus,
      horizon: nextHorizon,
      quarter: nextQuarter,
      meta: mergedMeta,
    },
    now
  );
  const nextMeta: EntityMeta =
    trackedUpdates !== undefined
      ? { ...mergedMeta, updates: trackedUpdates }
      : (() => {
          const copy = { ...mergedMeta };
          delete copy.updates;
          return copy;
        })();

  const run = db.transaction(() => {
    db.prepare(
      `UPDATE entities
       SET type = ?, title = ?, body = ?, status = ?, horizon = ?, quarter = ?, meta = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextType,
      nextTitle,
      nextBody,
      nextStatus,
      nextHorizon,
      nextQuarter,
      JSON.stringify(nextMeta),
      now,
      id
    );

    reindexEntity(db, id);
    if (nextTitle !== existing.title) {
      refreshIncomingLinksForEntity(db, id, nextTitle, existing.title);
      if (nextType === "stakeholder") {
        cascadeStakeholderRename(db, existing.title, nextTitle, id, now);
      }
    }
  });

  run();
  return getEntity(id);
}

/**
 * Propagate a stakeholder rename to task assignees, meeting attendees,
 * decision stakeholders, project owners, and [[wiki-links]] in entity bodies.
 */
function cascadeStakeholderRename(
  db: ReturnType<typeof getDb>,
  oldTitle: string,
  newTitle: string,
  stakeholderId: string,
  now: string
) {
  const oldTrimmed = oldTitle.trim();
  const newTrimmed = newTitle.trim();
  if (!oldTrimmed || oldTrimmed === newTrimmed) return;
  const oldLower = oldTrimmed.toLowerCase();

  db.prepare(
    "UPDATE tasks SET assignee = ?, updated_at = ? WHERE LOWER(TRIM(assignee)) = ?"
  ).run(newTrimmed, now, oldLower);

  const others = db
    .prepare(
      "SELECT id, body, meta FROM entities WHERE id != ? AND deleted_at IS NULL"
    )
    .all(stakeholderId) as Array<{ id: string; body: string; meta: string }>;

  const updateRow = db.prepare(
    "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
  );

  for (const row of others) {
    const bodyRes = rewriteWikiLinks(row.body, oldTrimmed, newTrimmed);
    let metaChanged = false;
    let nextMetaStr = row.meta;

    try {
      const metaObj = JSON.parse(row.meta || "{}") as Record<string, unknown>;
      if (Array.isArray(metaObj.attendees)) {
        const res = remapNameArray(
          metaObj.attendees as string[],
          oldLower,
          newTrimmed
        );
        if (res.changed) {
          metaObj.attendees = res.next;
          metaChanged = true;
        }
      }
      if (Array.isArray(metaObj.stakeholders)) {
        const res = remapNameArray(
          metaObj.stakeholders as string[],
          oldLower,
          newTrimmed
        );
        if (res.changed) {
          metaObj.stakeholders = res.next;
          metaChanged = true;
        }
      }
      if (typeof metaObj.owner === "string") {
        const trimmedOwner = metaObj.owner.trim();
        const isBracketed =
          trimmedOwner.startsWith("[[") && trimmedOwner.endsWith("]]");
        const cleanOwner = trimmedOwner.replace(/^\[\[|\]\]$/g, "").trim();
        if (cleanOwner.toLowerCase() === oldLower) {
          metaObj.owner = isBracketed ? `[[${newTrimmed}]]` : newTrimmed;
          metaChanged = true;
        }
      }
      if (metaChanged) {
        nextMetaStr = JSON.stringify(metaObj);
      }
    } catch {
      // Ignore malformed meta JSON
    }

    if (bodyRes.changed || metaChanged) {
      updateRow.run(bodyRes.next, nextMetaStr, now, row.id);
      reindexEntity(db, row.id);
    }
  }
}

export interface DeleteImpact {
  slices: number;
  meetings: number;
  decisions: number;
  tasks: number;
  total: number;
}

function collectChildEntities(
  db: ReturnType<typeof getDb>,
  entity: Entity
): { slices: string[]; meetings: string[]; decisions: string[] } {
  const slices: string[] = [];
  const meetings: string[] = [];
  const decisions: string[] = [];

  if (entity.type !== "project" && entity.type !== "meeting") {
    return { slices, meetings, decisions };
  }

  const rows = db
    .prepare(
      "SELECT id, type, meta FROM entities WHERE id != ? AND deleted_at IS NULL"
    )
    .all(entity.id) as Array<{ id: string; type: string; meta: string }>;

  for (const r of rows) {
    try {
      const m = JSON.parse(r.meta || "{}") as Record<string, unknown>;
      if (entity.type === "project") {
        if (r.type === "project" && m.parentProjectId === entity.id) {
          slices.push(r.id);
        } else if (r.type === "meeting" && m.projectId === entity.id) {
          meetings.push(r.id);
        } else if (r.type === "decision" && m.projectId === entity.id) {
          decisions.push(r.id);
        }
      } else if (entity.type === "meeting") {
        if (r.type === "decision" && m.meetingId === entity.id) {
          decisions.push(r.id);
        }
      }
    } catch {
      // Ignore malformed meta JSON
    }
  }

  return { slices, meetings, decisions };
}

export function getDeleteImpact(id: string): DeleteImpact {
  const db = getDb();
  const entity = getEntity(id);
  if (!entity || (entity.type !== "project" && entity.type !== "meeting")) {
    return { slices: 0, meetings: 0, decisions: 0, tasks: 0, total: 0 };
  }

  const { slices, meetings, decisions } = collectChildEntities(db, entity);
  let taskCount = 0;

  if (entity.type === "project") {
    const row = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM tasks WHERE project_id = ? OR source_entity_id = ?"
      )
      .get(id, id) as { cnt: number };
    taskCount = row?.cnt || 0;
  } else {
    const row = db
      .prepare("SELECT COUNT(*) as cnt FROM tasks WHERE source_entity_id = ?")
      .get(id) as { cnt: number };
    taskCount = row?.cnt || 0;
  }

  const total = slices.length + meetings.length + decisions.length + taskCount;
  return {
    slices: slices.length,
    meetings: meetings.length,
    decisions: decisions.length,
    tasks: taskCount,
    total,
  };
}

function softDeleteSingleEntity(
  db: ReturnType<typeof getDb>,
  targetId: string,
  now: string
): boolean {
  const res = db
    .prepare(
      "UPDATE entities SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"
    )
    .run(now, now, targetId);
  if (res.changes > 0) {
    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(targetId);
    db.prepare("DELETE FROM links WHERE source_id = ? OR target_id = ?").run(
      targetId,
      targetId
    );
  }
  return res.changes > 0;
}

function permanentDeleteSingleEntity(
  db: ReturnType<typeof getDb>,
  targetId: string
): boolean {
  db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(targetId);
  db.prepare("DELETE FROM links WHERE source_id = ? OR target_id = ?").run(
    targetId,
    targetId
  );
  db.prepare("UPDATE tasks SET project_id = NULL WHERE project_id = ?").run(
    targetId
  );
  const res = db.prepare("DELETE FROM entities WHERE id = ?").run(targetId);
  return res.changes > 0;
}

function unlinkChildEntities(
  db: ReturnType<typeof getDb>,
  entity: Entity,
  now: string
) {
  if (entity.type === "project") {
    db.prepare(
      "UPDATE tasks SET project_id = NULL, updated_at = ? WHERE project_id = ?"
    ).run(now, entity.id);
    db.prepare(
      "UPDATE tasks SET source_entity_id = NULL, source_line_index = NULL, updated_at = ? WHERE source_entity_id = ?"
    ).run(now, entity.id);
  } else if (entity.type === "meeting") {
    db.prepare(
      "UPDATE tasks SET source_entity_id = NULL, source_line_index = NULL, updated_at = ? WHERE source_entity_id = ?"
    ).run(now, entity.id);
  }

  const rows = db
    .prepare(
      "SELECT id, type, meta FROM entities WHERE id != ? AND deleted_at IS NULL"
    )
    .all(entity.id) as Array<{ id: string; type: string; meta: string }>;

  const updateMeta = db.prepare(
    "UPDATE entities SET meta = ?, updated_at = ? WHERE id = ?"
  );

  for (const r of rows) {
    try {
      const m = JSON.parse(r.meta || "{}") as Record<string, unknown>;
      let changed = false;
      if (entity.type === "project") {
        if (m.parentProjectId === entity.id) {
          delete m.parentProjectId;
          changed = true;
        }
        if (m.projectId === entity.id) {
          delete m.projectId;
          changed = true;
        }
      } else if (entity.type === "meeting") {
        if (m.meetingId === entity.id) {
          delete m.meetingId;
          changed = true;
        }
      }
      if (changed) {
        updateMeta.run(JSON.stringify(m), now, r.id);
        reindexEntity(db, r.id);
      }
    } catch {
      // Ignore malformed meta JSON
    }
  }
}

export function deleteEntity(
  id: string,
  options?: {
    permanent?: boolean;
    requireTrashed?: boolean;
    childAction?: "unlink" | "cascade";
  }
): boolean {
  const db = getDb();
  const run = db.transaction(() => {
    const now = new Date().toISOString();
    const existing = getEntity(id);

    if (options?.permanent) {
      if (options.requireTrashed) {
        const trashed = db
          .prepare(
            "SELECT id FROM entities WHERE id = ? AND deleted_at IS NOT NULL"
          )
          .get(id);
        if (!trashed) return false;
      }
      if (existing && options.childAction === "unlink") {
        unlinkChildEntities(db, existing, now);
      } else if (existing && options.childAction === "cascade") {
        const children = collectChildEntities(db, existing);
        const childIds = [
          ...children.slices,
          ...children.meetings,
          ...children.decisions,
        ];
        if (existing.type === "project") {
          db.prepare(
            "DELETE FROM tasks WHERE project_id = ? OR source_entity_id = ?"
          ).run(id, id);
          for (const mtgId of children.meetings) {
            db.prepare("DELETE FROM tasks WHERE source_entity_id = ?").run(
              mtgId
            );
          }
        } else if (existing.type === "meeting") {
          db.prepare("DELETE FROM tasks WHERE source_entity_id = ?").run(id);
        }
        for (const cid of childIds) {
          permanentDeleteSingleEntity(db, cid);
        }
      }
      return permanentDeleteSingleEntity(db, id);
    }

    if (!existing) return false;

    if (options?.childAction === "unlink") {
      unlinkChildEntities(db, existing, now);
    } else if (options?.childAction === "cascade") {
      const children = collectChildEntities(db, existing);
      const childIds = [
        ...children.slices,
        ...children.meetings,
        ...children.decisions,
      ];
      if (existing.type === "project") {
        db.prepare(
          "DELETE FROM tasks WHERE project_id = ? OR source_entity_id = ?"
        ).run(id, id);
        for (const mtgId of children.meetings) {
          db.prepare("DELETE FROM tasks WHERE source_entity_id = ?").run(mtgId);
        }
      } else if (existing.type === "meeting") {
        db.prepare("DELETE FROM tasks WHERE source_entity_id = ?").run(id);
      }
      for (const cid of childIds) {
        softDeleteSingleEntity(db, cid, now);
      }
    }

    return softDeleteSingleEntity(db, id, now);
  });

  return run();
}

export function listTrashedEntities(): Entity[] {
  const db = getDb();
  const tagsMap = getTagsMap(db);
  const rows = db
    .prepare(
      "SELECT * FROM entities WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC"
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => rowToEntity(r, tagsMap.get(r.id as string) || []));
}

export function restoreEntity(id: string): Entity | null {
  const db = getDb();
  const now = new Date().toISOString();
  const restored = db.transaction(() => {
    const res = db
      .prepare(
        "UPDATE entities SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL"
      )
      .run(now, id);
    if (res.changes === 0) return false;
    reindexEntity(db, id);
    const entity = getEntity(id);
    if (entity) {
      refreshIncomingLinksForEntity(db, id, entity.title);
    }
    return true;
  })();

  return restored ? getEntity(id) : null;
}

export function purgeTrash(): number {
  const db = getDb();
  return db.transaction(() => {
    const trashed = db
      .prepare("SELECT id FROM entities WHERE deleted_at IS NOT NULL")
      .all() as Array<{ id: string }>;
    const delFts = db.prepare("DELETE FROM entities_fts WHERE entity_id = ?");
    const clearProj = db.prepare(
      "UPDATE tasks SET project_id = NULL WHERE project_id = ?"
    );
    for (const row of trashed) {
      delFts.run(row.id);
      clearProj.run(row.id);
    }
    const res = db
      .prepare("DELETE FROM entities WHERE deleted_at IS NOT NULL")
      .run();
    return res.changes;
  })();
}

export function getBacklinks(entityId: string): EntityLink[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT l.source_id, l.target_id, l.target_title, l.context_snippet,
              e.title as source_title, e.type as source_type, e.updated_at as source_updated_at
       FROM links l
       JOIN entities e ON e.id = l.source_id
       WHERE l.target_id = ? AND e.deleted_at IS NULL
       ORDER BY e.updated_at DESC`
    )
    .all(entityId) as EntityLink[];
}

export function getOutgoingLinks(entityId: string): EntityLink[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT l.source_id, l.target_id, l.target_title, l.context_snippet,
              e.type as target_type, e.type as source_type
       FROM links l
       JOIN entities e ON e.id = l.target_id
       WHERE l.source_id = ? AND e.deleted_at IS NULL`
    )
    .all(entityId) as EntityLink[];
}

export function hasSampleData(): boolean {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM entities WHERE is_sample = 1 AND deleted_at IS NULL"
    )
    .get() as { cnt: number };
  return row.cnt > 0;
}

export function clearSampleData(): {
  deletedEntities: number;
  deletedTasks: number;
} {
  const db = getDb();
  return db.transaction(() => {
    const sampleIds = db
      .prepare("SELECT id FROM entities WHERE is_sample = 1")
      .all() as Array<{ id: string }>;
    const delFts = db.prepare("DELETE FROM entities_fts WHERE entity_id = ?");
    const clearProj = db.prepare(
      "UPDATE tasks SET project_id = NULL WHERE project_id = ?"
    );
    for (const row of sampleIds) {
      delFts.run(row.id);
      clearProj.run(row.id);
    }
    const tasksRes = db.prepare("DELETE FROM tasks WHERE is_sample = 1").run();
    const entRes = db.prepare("DELETE FROM entities WHERE is_sample = 1").run();
    return {
      deletedEntities: entRes.changes,
      deletedTasks: tasksRes.changes,
    };
  })();
}

export function getAllTags(): Array<{ tag: string; count: number }> {
  const db = getDb();
  return db
    .prepare(
      `SELECT t.tag, COUNT(*) as count
       FROM tags t
       JOIN entities e ON e.id = t.entity_id
       WHERE e.deleted_at IS NULL
       GROUP BY t.tag
       ORDER BY count DESC, t.tag ASC`
    )
    .all() as Array<{ tag: string; count: number }>;
}

/**
 * Fast aggregate counts for the workspace sidebar & status bar (avoids loading all entity rows).
 */
export function getWorkspaceCounts(): {
  totalEntities: number;
  unprocessedCaptures: number;
  openTasks: number;
  trashedEntities: number;
} {
  const db = getDb();
  const entRow = db
    .prepare(
      `SELECT
         SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) as total_entities,
         SUM(CASE WHEN deleted_at IS NULL AND type = 'capture' AND status = 'unprocessed' THEN 1 ELSE 0 END) as unprocessed_captures,
         SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) as trashed_entities
       FROM entities`
    )
    .get() as {
    total_entities: number | null;
    unprocessed_captures: number | null;
    trashed_entities: number | null;
  };

  const taskRow = db
    .prepare(
      `SELECT COUNT(*) as open_tasks
       FROM tasks t
       LEFT JOIN entities src ON src.id = t.source_entity_id
       WHERE t.done = 0 AND t.archived_at IS NULL
         AND (src.id IS NULL OR src.deleted_at IS NULL)`
    )
    .get() as { open_tasks: number };

  return {
    totalEntities: Number(entRow.total_entities || 0),
    unprocessedCaptures: Number(entRow.unprocessed_captures || 0),
    openTasks: Number(taskRow.open_tasks || 0),
    trashedEntities: Number(entRow.trashed_entities || 0),
  };
}
