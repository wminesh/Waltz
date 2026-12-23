import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  extractCheckboxTasks,
  extractTags,
  extractWikiLinks,
  removeCheckboxLine,
  toggleCheckboxLine,
} from "./parser";
import type {
  Entity,
  EntityBriefing,
  EntityLink,
  EntityMeta,
  EntityType,
  GraphData,
  GraphEdge,
  GraphEdgeKind,
  ImportEntityResolution,
  ImportPreviewEntity,
  ImportPreviewResult,
  ImportPreviewTask,
  ProjectHorizon,
  RelatedContextItem,
  SearchResult,
  StakeholderPrepBrief,
  TaskItem,
} from "./types";
import { seedDatabase } from "./seed";

const SCHEMA_VERSION = 3;

const globalForDb = globalThis as unknown as {
  __waltzDb?: Database.Database;
  __waltzDbPath?: string;
  __waltzSchemaVersion?: number;
};

function getDbPath(): string {
  if (process.env.WALTZ_DB_PATH) {
    return process.env.WALTZ_DB_PATH;
  }
  return path.join(process.cwd(), "data", "waltz.db");
}

export function getDb(): Database.Database {
  const dbPath = getDbPath();
  if (globalForDb.__waltzDb && globalForDb.__waltzDbPath === dbPath) {
    if (globalForDb.__waltzSchemaVersion !== SCHEMA_VERSION) {
      initSchema(globalForDb.__waltzDb);
      globalForDb.__waltzSchemaVersion = SCHEMA_VERSION;
    }
    return globalForDb.__waltzDb;
  }

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  initSchema(db);

  if (process.env.WALTZ_SKIP_SEED !== "1") {
    const countRow = db
      .prepare("SELECT COUNT(*) as cnt FROM entities")
      .get() as { cnt: number };
    if (countRow.cnt === 0) {
      seedDatabase(db, reindexEntity);
    }
  }

  globalForDb.__waltzDb = db;
  globalForDb.__waltzDbPath = dbPath;
  globalForDb.__waltzSchemaVersion = SCHEMA_VERSION;
  return db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '',
      horizon TEXT NOT NULL DEFAULT '',
      quarter TEXT NOT NULL DEFAULT '',
      meta TEXT NOT NULL DEFAULT '{}',
      is_sample INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at DESC);

    CREATE TABLE IF NOT EXISTS links (
      source_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_title TEXT NOT NULL,
      context_snippet TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (source_id, target_id),
      FOREIGN KEY (source_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (target_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_id);

    CREATE TABLE IF NOT EXISTS tags (
      entity_id TEXT NOT NULL,
      tag TEXT NOT NULL,
      PRIMARY KEY (entity_id, tag),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      source_entity_id TEXT,
      source_line_index INTEGER,
      project_id TEXT,
      assignee TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (source_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_done ON tasks(done);
    CREATE INDEX IF NOT EXISTS idx_tasks_source ON tasks(source_entity_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
      entity_id UNINDEXED,
      type UNINDEXED,
      title,
      body,
      tags_text,
      meta_text
    );
  `);

  const entityCols = db
    .prepare("PRAGMA table_info(entities)")
    .all() as Array<{ name: string }>;
  if (!entityCols.some((c) => c.name === "deleted_at")) {
    db.exec("ALTER TABLE entities ADD COLUMN deleted_at TEXT DEFAULT NULL");
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at)"
  );

  const taskCols = db
    .prepare("PRAGMA table_info(tasks)")
    .all() as Array<{ name: string }>;
  if (!taskCols.some((c) => c.name === "archived_at")) {
    db.exec("ALTER TABLE tasks ADD COLUMN archived_at TEXT DEFAULT NULL");
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_tasks_archived ON tasks(archived_at)"
  );
}

function rowToEntity(
  row: Record<string, unknown>,
  tags: string[] = []
): Entity {
  let meta: EntityMeta = {};
  try {
    meta = JSON.parse((row.meta as string) || "{}");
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

function getTagsMap(db: Database.Database): Map<string, string[]> {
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

export function reindexEntity(db: Database.Database, entityId: string) {
  const row = db
    .prepare("SELECT * FROM entities WHERE id = ?")
    .get(entityId) as Record<string, unknown> | undefined;
  if (!row || row.deleted_at) {
    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(entityId);
    return;
  }

  const entity = rowToEntity(row);
  const metaTextParts: string[] = [];
  if (entity.meta.owner) metaTextParts.push(entity.meta.owner);
  if (entity.meta.subtitle) metaTextParts.push(entity.meta.subtitle);
  if (entity.meta.summary) metaTextParts.push(entity.meta.summary);
  if (entity.meta.role) metaTextParts.push(entity.meta.role);
  if (entity.meta.team) metaTextParts.push(entity.meta.team);
  if (entity.meta.context) metaTextParts.push(entity.meta.context);
  if (entity.meta.decision) metaTextParts.push(entity.meta.decision);
  if (entity.meta.rationale) metaTextParts.push(entity.meta.rationale);
  if (entity.meta.attendees?.length) {
    metaTextParts.push(entity.meta.attendees.join(" "));
  }
  if (entity.meta.stakeholders?.length) {
    metaTextParts.push(entity.meta.stakeholders.join(" "));
  }
  if (entity.meta.keyOutcomes?.length) {
    metaTextParts.push(entity.meta.keyOutcomes.join(" "));
  }
  if (entity.meta.blockers?.length) {
    metaTextParts.push(entity.meta.blockers.join(" "));
  }
  if (entity.meta.risks?.length) {
    metaTextParts.push(
      entity.meta.risks.map((r) => `${r.risk} ${r.impact}`).join(" ")
    );
  }
  if (entity.meta.dependencies?.length) {
    metaTextParts.push(
      entity.meta.dependencies
        .map((d) => `${d.dependency} ${d.affects}`)
        .join(" ")
    );
  }

  const combinedText = [entity.title, entity.body, ...metaTextParts].join("\n");

  // 1. Reindex tags
  const extractedTags = extractTags(combinedText);
  db.prepare("DELETE FROM tags WHERE entity_id = ?").run(entityId);
  const insertTag = db.prepare(
    "INSERT OR IGNORE INTO tags (entity_id, tag) VALUES (?, ?)"
  );
  for (const tag of extractedTags) {
    insertTag.run(entityId, tag);
  }

  // 2. Reindex FTS5
  db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(entityId);
  db.prepare(
    "INSERT INTO entities_fts (entity_id, type, title, body, tags_text, meta_text) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(
    entityId,
    entity.type,
    entity.title,
    entity.body,
    extractedTags.join(" "),
    metaTextParts.join(" ")
  );

  // 3. Reindex wiki-links & structured entity references
  db.prepare("DELETE FROM links WHERE source_id = ?").run(entityId);
  const allTargets = db
    .prepare("SELECT id, title FROM entities WHERE id != ? AND deleted_at IS NULL")
    .all(entityId) as Array<{ id: string; title: string }>;
  const titleToTarget = new Map<string, { id: string; title: string }>();
  const idToTarget = new Map<string, { id: string; title: string }>();
  for (const t of allTargets) {
    titleToTarget.set(t.title.toLowerCase(), t);
    idToTarget.set(t.id, t);
  }

  const insertLink = db.prepare(
    "INSERT OR IGNORE INTO links (source_id, target_id, target_title, context_snippet) VALUES (?, ?, ?, ?)"
  );

  const wikiLinks = extractWikiLinks(combinedText);
  for (const wl of wikiLinks) {
    const target = titleToTarget.get(wl.title.toLowerCase());
    if (target) {
      insertLink.run(entityId, target.id, target.title, wl.snippet);
    }
  }

  if (entity.meta.projectId) {
    const proj = idToTarget.get(entity.meta.projectId);
    if (proj) {
      insertLink.run(entityId, proj.id, proj.title, `Linked project: ${proj.title}`);
    }
  }

  if (entity.meta.parentProjectId) {
    const parentProj = idToTarget.get(entity.meta.parentProjectId);
    if (parentProj) {
      insertLink.run(
        entityId,
        parentProj.id,
        parentProj.title,
        `Parent project: ${parentProj.title}`
      );
    }
  }

  for (const name of [
    ...(entity.meta.attendees || []),
    ...(entity.meta.stakeholders || []),
  ]) {
    const clean = name.replace(/^\[\[|\]\]$/g, "").trim();
    const target =
      idToTarget.get(clean) || titleToTarget.get(clean.toLowerCase());
    if (target) {
      insertLink.run(
        entityId,
        target.id,
        target.title,
        `Involved: ${target.title}`
      );
    }
  }

  // 4. Sync Markdown checkbox tasks (- [ ] ...)
  if (
    entity.type === "meeting" ||
    entity.type === "note" ||
    entity.type === "capture" ||
    entity.type === "project"
  ) {
    syncMarkdownTasks(db, entity);
  }
}

function syncMarkdownTasks(db: Database.Database, entity: Entity) {
  const parsed = extractCheckboxTasks(entity.body);
  const existing = db
    .prepare(
      "SELECT * FROM tasks WHERE source_entity_id = ? AND source_line_index IS NOT NULL"
    )
    .all(entity.id) as Array<Record<string, unknown>>;

  const existingByLine = new Map<number, Record<string, unknown>>();
  for (const row of existing) {
    existingByLine.set(Number(row.source_line_index), row);
  }

  const now = new Date().toISOString();
  const seenLines = new Set<number>();

  for (const item of parsed) {
    seenLines.add(item.lineIndex);
    const prev = existingByLine.get(item.lineIndex);
    if (prev) {
      db.prepare(
        "UPDATE tasks SET title = ?, done = ?, updated_at = ? WHERE id = ?"
      ).run(item.title, item.done ? 1 : 0, now, prev.id as string);
    } else {
      const inferredProjectId =
        entity.type === "project" ? entity.id : entity.meta.projectId || null;
      db.prepare(
        `INSERT INTO tasks (
          id, title, done, source_entity_id, source_line_index,
          project_id, assignee, due_date, priority, is_sample, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 'medium', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        item.title,
        item.done ? 1 : 0,
        entity.id,
        item.lineIndex,
        inferredProjectId,
        item.firstMention,
        entity.is_sample,
        now,
        now
      );
    }
  }

  for (const row of existing) {
    const lineIdx = Number(row.source_line_index);
    if (!seenLines.has(lineIdx)) {
      db.prepare("DELETE FROM tasks WHERE id = ?").run(row.id as string);
    }
  }
}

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

  db.prepare(
    `INSERT INTO entities (id, type, title, body, status, horizon, quarter, meta, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.type,
    input.title.trim() || "Untitled",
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
    patch.title !== undefined ? patch.title.trim() || "Untitled" : existing.title;
  const nextBody = patch.body ?? existing.body;
  const nextStatus = patch.status ?? existing.status;
  const nextHorizon = patch.horizon ?? existing.horizon;
  const nextQuarter = patch.quarter ?? existing.quarter;
  const nextMeta =
    patch.meta !== undefined ? { ...existing.meta, ...patch.meta } : existing.meta;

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
  return getEntity(id);
}

export function deleteEntity(
  id: string,
  options?: { permanent?: boolean }
): boolean {
  const db = getDb();
  db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(id);
  if (options?.permanent) {
    const res = db.prepare("DELETE FROM entities WHERE id = ?").run(id);
    return res.changes > 0;
  }
  const now = new Date().toISOString();
  const res = db
    .prepare(
      "UPDATE entities SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"
    )
    .run(now, now, id);
  return res.changes > 0;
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
  const res = db
    .prepare(
      "UPDATE entities SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL"
    )
    .run(now, id);
  if (res.changes === 0) return null;
  reindexEntity(db, id);
  return getEntity(id);
}

export function purgeTrash(): number {
  const db = getDb();
  const trashed = db
    .prepare("SELECT id FROM entities WHERE deleted_at IS NOT NULL")
    .all() as Array<{ id: string }>;
  for (const row of trashed) {
    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(row.id);
  }
  const res = db
    .prepare("DELETE FROM entities WHERE deleted_at IS NOT NULL")
    .run();
  return res.changes;
}

export function getBacklinks(entityId: string): EntityLink[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT l.source_id, l.target_id, l.target_title, l.context_snippet,
              e.title as source_title, e.type as source_type, e.updated_at as source_updated_at
       FROM links l
       JOIN entities e ON e.id = l.source_id
       WHERE l.target_id = ? AND e.deleted_at IS NULL
       ORDER BY e.updated_at DESC`
    )
    .all(entityId) as EntityLink[];
  return rows;
}

export function getOutgoingLinks(entityId: string): EntityLink[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT l.source_id, l.target_id, l.target_title, l.context_snippet,
              e.type as source_type
       FROM links l
       JOIN entities e ON e.id = l.target_id
       WHERE l.source_id = ? AND e.deleted_at IS NULL`
    )
    .all(entityId) as EntityLink[];
  return rows;
}

export function searchEntities(
  query: string,
  options?: { type?: EntityType; tag?: string; limit?: number }
): SearchResult[] {
  const db = getDb();
  const tagsMap = getTagsMap(db);
  const limit = options?.limit ?? 30;
  const trimmed = query.trim();

  if (!trimmed) {
    return listEntities({ type: options?.type, tag: options?.tag })
      .slice(0, limit)
      .map((e) => ({
        id: e.id,
        type: e.type,
        title: e.title,
        snippet: e.body.slice(0, 140),
        status: e.status,
        tags: e.tags || [],
        updated_at: e.updated_at,
      }));
  }

  // Build safe FTS5 prefix query
  const tokens = trimmed
    .replace(/["'*()]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => `"${t}"*`);

  if (tokens.length === 0) return [];

  const ftsQuery = tokens.join(" ");
  const clauses: string[] = ["entities_fts MATCH ?", "e.deleted_at IS NULL"];
  const params: unknown[] = [ftsQuery];

  if (options?.type) {
    clauses.push("e.type = ?");
    params.push(options.type);
  }
  if (options?.tag) {
    clauses.push(
      "EXISTS (SELECT 1 FROM tags t WHERE t.entity_id = e.id AND t.tag = ?)"
    );
    params.push(options.tag.toLowerCase());
  }

  params.push(limit);

  const rows = db
    .prepare(
      `SELECT e.id, e.type, e.title, e.status, e.updated_at,
              snippet(entities_fts, 3, '', '', '...', 18) as snippet
       FROM entities_fts
       JOIN entities e ON e.id = entities_fts.entity_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY rank
       LIMIT ?`
    )
    .all(...params) as Array<{
    id: string;
    type: EntityType;
    title: string;
    status: string;
    updated_at: string;
    snippet: string;
  }>;

  return rows.map((r) => ({
    ...r,
    tags: tagsMap.get(r.id) || [],
  }));
}

export function searchTasks(query: string, limit = 15): TaskItem[] {
  const db = getDb();
  const trimmed = query.trim().toLowerCase();
  const clauses: string[] = ["(src.id IS NULL OR src.deleted_at IS NULL)"];
  const params: unknown[] = [];

  if (trimmed) {
    clauses.push(
      "(LOWER(t.title) LIKE ? OR LOWER(t.assignee) LIKE ? OR LOWER(COALESCE(proj.title, '')) LIKE ?)"
    );
    const pat = `%${trimmed}%`;
    params.push(pat, pat, pat);
  }
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT t.*,
              src.title as source_entity_title,
              src.type as source_entity_type,
              proj.title as project_title
       FROM tasks t
       LEFT JOIN entities src ON src.id = t.source_entity_id
       LEFT JOIN entities proj ON proj.id = t.project_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY t.done ASC,
                CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                t.updated_at DESC
       LIMIT ?`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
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
  }));
}

export const TASK_ARCHIVE_DAYS = 5;

export function archiveOldDoneTasks(
  db: Database.Database = getDb(),
  maxAgeDays = TASK_ARCHIVE_DAYS
): number {
  const cutoff = new Date(
    Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
  ).toISOString();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE tasks
       SET archived_at = ?
       WHERE done = 1 AND archived_at IS NULL AND updated_at <= ?`
    )
    .run(now, cutoff);
  return res.changes;
}

export function listTasks(filters?: {
  done?: boolean;
  project_id?: string;
  assignee?: string;
  archived?: boolean;
  includeArchived?: boolean;
}): TaskItem[] {
  const db = getDb();
  archiveOldDoneTasks(db);

  const clauses: string[] = ["(src.id IS NULL OR src.deleted_at IS NULL)"];
  const params: unknown[] = [];

  if (filters?.archived === true) {
    clauses.push("t.archived_at IS NOT NULL");
  } else if (!filters?.includeArchived) {
    clauses.push("t.archived_at IS NULL");
  }
  if (filters?.done !== undefined) {
    clauses.push("t.done = ?");
    params.push(filters.done ? 1 : 0);
  }
  if (filters?.project_id) {
    clauses.push("t.project_id = ?");
    params.push(filters.project_id);
  }
  if (filters?.assignee) {
    clauses.push("LOWER(t.assignee) LIKE ?");
    params.push(`%${filters.assignee.toLowerCase()}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT t.*,
              src.title as source_entity_title,
              src.type as source_entity_type,
              proj.title as project_title
       FROM tasks t
       LEFT JOIN entities src ON src.id = t.source_entity_id
       LEFT JOIN entities proj ON proj.id = t.project_id
       ${where}
       ORDER BY t.done ASC,
                CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                t.created_at DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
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
  }));
}

export function createTask(input: {
  title: string;
  project_id?: string | null;
  assignee?: string;
  due_date?: string;
  priority?: "low" | "medium" | "high";
}): TaskItem {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tasks (
      id, title, done, source_entity_id, source_line_index,
      project_id, assignee, due_date, priority, is_sample, created_at, updated_at
    ) VALUES (?, ?, 0, NULL, NULL, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    input.title.trim(),
    input.project_id || null,
    input.assignee || "",
    input.due_date || "",
    input.priority || "medium",
    now,
    now
  );

  return listTasks().find((t) => t.id === id)!;
}

export function updateTask(
  id: string,
  patch: Partial<{
    title: string;
    done: boolean;
    project_id: string | null;
    assignee: string;
    due_date: string;
    priority: "low" | "medium" | "high";
    archived_at: string | null;
  }>
): TaskItem | null {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM tasks WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextTitle =
    patch.title !== undefined ? patch.title.trim() : (existing.title as string);
  const nextDone =
    patch.done !== undefined ? (patch.done ? 1 : 0) : Number(existing.done);
  const nextProjectId =
    patch.project_id !== undefined
      ? patch.project_id
      : ((existing.project_id as string) || null);
  const nextAssignee =
    patch.assignee !== undefined
      ? patch.assignee
      : (existing.assignee as string);
  const nextDueDate =
    patch.due_date !== undefined
      ? patch.due_date
      : (existing.due_date as string);
  const nextPriority =
    patch.priority !== undefined
      ? patch.priority
      : (existing.priority as "low" | "medium" | "high");
  const nextArchivedAt =
    patch.archived_at !== undefined
      ? patch.archived_at
      : patch.done === false
        ? null
        : ((existing.archived_at as string) || null);

  db.prepare(
    `UPDATE tasks
     SET title = ?, done = ?, project_id = ?, assignee = ?, due_date = ?, priority = ?, archived_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextTitle,
    nextDone,
    nextProjectId,
    nextAssignee,
    nextDueDate,
    nextPriority,
    nextArchivedAt,
    now,
    id
  );

  // Bidirectional sync back to source Markdown checkbox line
  if (
    patch.done !== undefined &&
    existing.source_entity_id &&
    existing.source_line_index !== null &&
    existing.source_line_index !== undefined
  ) {
    const src = getEntity(existing.source_entity_id as string);
    if (src) {
      const updatedBody = toggleCheckboxLine(
        src.body,
        Number(existing.source_line_index),
        patch.done
      );
      if (updatedBody !== src.body) {
        db.prepare("UPDATE entities SET body = ?, updated_at = ? WHERE id = ?").run(
          updatedBody,
          now,
          src.id
        );
        reindexEntity(db, src.id);
      }
    }
  }

  return listTasks({ includeArchived: true }).find((t) => t.id === id) || null;
}

export function deleteTask(id: string): boolean {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM tasks WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) return false;

  const res = db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
  if (res.changes === 0) return false;

  if (
    existing.source_entity_id &&
    existing.source_line_index !== null &&
    existing.source_line_index !== undefined
  ) {
    const src = getEntity(existing.source_entity_id as string);
    if (src) {
      const updatedBody = removeCheckboxLine(
        src.body,
        Number(existing.source_line_index)
      );
      if (updatedBody !== src.body) {
        const now = new Date().toISOString();
        db.prepare(
          "UPDATE entities SET body = ?, updated_at = ? WHERE id = ?"
        ).run(updatedBody, now, src.id);
        reindexEntity(db, src.id);
      }
    }
  }

  return true;
}

function inferEdgeKind(
  sourceType: EntityType,
  targetType: EntityType
): GraphEdgeKind {
  if (
    (sourceType === "meeting" && targetType === "decision") ||
    (sourceType === "decision" && targetType === "meeting")
  ) {
    return "decided";
  }
  if (
    (sourceType === "decision" && targetType === "project") ||
    (sourceType === "project" && targetType === "decision")
  ) {
    return "shapes";
  }
  if (
    (sourceType === "meeting" && targetType === "stakeholder") ||
    (sourceType === "stakeholder" && targetType === "meeting")
  ) {
    return "attended";
  }
  if (
    (sourceType === "capture" || sourceType === "note") &&
    targetType === "project"
  ) {
    return "informs";
  }
  if (sourceType === "project" && targetType === "project") {
    return "relates";
  }
  return "mentions";
}

export function getGraphData(filters?: {
  types?: EntityType[];
  tag?: string;
}): GraphData {
  const db = getDb();
  const entities = listEntities({ tag: filters?.tag }).filter((e) =>
    filters?.types && filters.types.length > 0
      ? filters.types.includes(e.type)
      : true
  );
  const entityMap = new Map<string, Entity>();
  const entityByTitle = new Map<string, Entity>();
  for (const e of entities) {
    entityMap.set(e.id, e);
    entityByTitle.set(e.title.toLowerCase(), e);
  }

  const openTaskRows = db
    .prepare(
      "SELECT source_entity_id, project_id FROM tasks WHERE done = 0"
    )
    .all() as Array<{
    source_entity_id: string | null;
    project_id: string | null;
  }>;

  const openTaskCountMap = new Map<string, number>();
  for (const row of openTaskRows) {
    if (row.source_entity_id && entityMap.has(row.source_entity_id)) {
      openTaskCountMap.set(
        row.source_entity_id,
        (openTaskCountMap.get(row.source_entity_id) || 0) + 1
      );
    }
    if (
      row.project_id &&
      row.project_id !== row.source_entity_id &&
      entityMap.has(row.project_id)
    ) {
      openTaskCountMap.set(
        row.project_id,
        (openTaskCountMap.get(row.project_id) || 0) + 1
      );
    }
  }

  const links = db
    .prepare("SELECT source_id, target_id, context_snippet FROM links")
    .all() as Array<{
    source_id: string;
    target_id: string;
    context_snippet: string;
  }>;

  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (edge: GraphEdge) => {
    if (edge.source === edge.target) return;
    const key = `${edge.source}->${edge.target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push(edge);
  };

  for (const l of links) {
    const src = entityMap.get(l.source_id);
    const tgt = entityMap.get(l.target_id);
    if (!src || !tgt) continue;
    addEdge({
      source: l.source_id,
      target: l.target_id,
      kind: inferEdgeKind(src.type, tgt.type),
      snippet: l.context_snippet || "",
    });
  }

  // Derive implicit edges from entity metadata when not already explicitly linked
  for (const src of entities) {
    if (src.meta.projectId && entityMap.has(src.meta.projectId)) {
      const tgt = entityMap.get(src.meta.projectId)!;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: inferEdgeKind(src.type, tgt.type),
        snippet: "Linked via project metadata",
        implicit: true,
      });
    }
    if (src.meta.parentProjectId && entityMap.has(src.meta.parentProjectId)) {
      const tgt = entityMap.get(src.meta.parentProjectId)!;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: inferEdgeKind(src.type, tgt.type),
        snippet: "Slice of parent project",
        implicit: true,
      });
    }
    if (src.meta.meetingId && entityMap.has(src.meta.meetingId)) {
      const tgt = entityMap.get(src.meta.meetingId)!;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: inferEdgeKind(src.type, tgt.type),
        snippet: "Linked via meeting metadata",
        implicit: true,
      });
    }
    const peopleRefs = [
      ...(src.meta.attendees || []),
      ...(src.meta.stakeholders || []),
    ];
    for (const ref of peopleRefs) {
      const tgt =
        entityMap.get(ref) || entityByTitle.get(ref.trim().toLowerCase());
      if (!tgt) continue;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: src.type === "meeting" ? "attended" : inferEdgeKind(src.type, tgt.type),
        snippet: `Listed in ${src.type} metadata`,
        implicit: true,
      });
    }
  }

  const degreeMap = new Map<string, number>();
  for (const e of edges) {
    degreeMap.set(e.source, (degreeMap.get(e.source) || 0) + 1);
    degreeMap.set(e.target, (degreeMap.get(e.target) || 0) + 1);
  }

  return {
    nodes: entities.map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      status: e.status,
      horizon: e.horizon,
      updated_at: e.updated_at,
      tags: e.tags || [],
      degree: degreeMap.get(e.id) || 0,
      openTaskCount: openTaskCountMap.get(e.id) || 0,
    })),
    edges,
  };
}

export function getRelatedContext(
  entityId: string,
  limit = 8
): RelatedContextItem[] {
  const graph = getGraphData();
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const targetNode = nodeMap.get(entityId);
  if (!targetNode) return [];

  const adj = new Map<string, Set<string>>();
  for (const e of graph.edges) {
    if (!adj.has(e.source)) adj.set(e.source, new Set());
    if (!adj.has(e.target)) adj.set(e.target, new Set());
    adj.get(e.source)!.add(e.target);
    adj.get(e.target)!.add(e.source);
  }

  const directNeighbors = adj.get(entityId) || new Set<string>();
  const candidates = new Map<
    string,
    { score: number; reasons: Set<string> }
  >();

  const addCandidate = (id: string, points: number, reason: string) => {
    if (id === entityId || directNeighbors.has(id)) return;
    let entry = candidates.get(id);
    if (!entry) {
      entry = { score: 0, reasons: new Set() };
      candidates.set(id, entry);
    }
    entry.score += points;
    entry.reasons.add(reason);
  };

  // 2-hop graph paths
  for (const midId of directNeighbors) {
    const midNode = nodeMap.get(midId);
    if (!midNode) continue;
    const hop2Set = adj.get(midId);
    if (!hop2Set) continue;
    for (const hop2Id of hop2Set) {
      addCandidate(hop2Id, 2, `via ${midNode.title}`);
    }
  }

  // Shared #tags
  const targetTags = new Set(targetNode.tags);
  if (targetTags.size > 0) {
    for (const node of graph.nodes) {
      if (node.id === entityId || directNeighbors.has(node.id)) continue;
      for (const tag of node.tags) {
        if (targetTags.has(tag)) {
          addCandidate(node.id, 1, `via #${tag}`);
        }
      }
    }
  }

  const items: RelatedContextItem[] = [];
  for (const [id, data] of candidates.entries()) {
    const node = nodeMap.get(id);
    if (!node) continue;
    items.push({
      id: node.id,
      type: node.type,
      title: node.title,
      status: node.status,
      updated_at: node.updated_at,
      score: data.score,
      reasons: Array.from(data.reasons).slice(0, 3),
    });
  }

  items.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.updated_at.localeCompare(a.updated_at);
  });

  return items.slice(0, limit);
}

export function getEntityBriefing(entityId: string): EntityBriefing | null {
  const entity = getEntity(entityId);
  if (!entity) return null;

  const graph = getGraphData();
  const adj = new Map<string, Set<string>>();
  for (const e of graph.edges) {
    if (!adj.has(e.source)) adj.set(e.source, new Set());
    if (!adj.has(e.target)) adj.set(e.target, new Set());
    adj.get(e.source)!.add(e.target);
    adj.get(e.target)!.add(e.source);
  }

  const hop1 = adj.get(entityId) || new Set<string>();
  const hop2 = new Set<string>();
  for (const mid of hop1) {
    for (const next of adj.get(mid) || []) {
      if (next !== entityId && !hop1.has(next)) {
        hop2.add(next);
      }
    }
  }

  const scopeIds = new Set<string>([entityId, ...hop1, ...hop2]);
  const allEntities = listEntities();
  const scopedEntities = allEntities.filter((e) => scopeIds.has(e.id));

  const hopRank = (id: string) => (id === entityId ? 0 : hop1.has(id) ? 1 : 2);

  const projects = scopedEntities
    .filter((e) => e.type === "project")
    .sort((a, b) => hopRank(a.id) - hopRank(b.id) || b.updated_at.localeCompare(a.updated_at))
    .map((p) => ({
      id: p.id,
      title: p.title,
      status: p.status,
      horizon: p.horizon,
    }));

  const decisionPriority: Record<string, number> = {
    revisited: 0,
    proposed: 1,
    accepted: 2,
    superseded: 3,
  };
  const decisions = scopedEntities
    .filter((e) => e.type === "decision" && e.id !== entityId)
    .sort((a, b) => {
      const pa = decisionPriority[a.status] ?? 4;
      const pb = decisionPriority[b.status] ?? 4;
      if (pa !== pb) return pa - pb;
      return b.updated_at.localeCompare(a.updated_at);
    })
    .map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      updated_at: d.updated_at,
    }));

  const recentMeetings = scopedEntities
    .filter((e) => e.type === "meeting" && e.id !== entityId)
    .sort((a, b) => {
      const da = a.meta.date || a.updated_at;
      const dbDate = b.meta.date || b.updated_at;
      return dbDate.localeCompare(da);
    })
    .slice(0, 5)
    .map((m) => ({
      id: m.id,
      title: m.title,
      date: m.meta.date || "",
      updated_at: m.updated_at,
    }));

  const projectIds = new Set(projects.map((p) => p.id));
  const titleLower = entity.title.trim().toLowerCase();
  const openTasks = listTasks({ done: false })
    .filter(
      (t) =>
        t.source_entity_id === entityId ||
        (t.source_entity_id && hop1.has(t.source_entity_id)) ||
        (t.project_id && projectIds.has(t.project_id)) ||
        (entity.type === "stakeholder" &&
          t.assignee.trim().toLowerCase() === titleLower)
    )
    .map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      due_date: t.due_date,
      assignee: t.assignee,
      project_title: t.project_title || null,
    }));

  const lines: string[] = [
    `# Briefing: ${entity.title} (${entity.type})`,
    "",
  ];
  if (projects.length > 0) {
    lines.push("## Linked Projects");
    for (const p of projects) {
      lines.push(
        `- **${p.title}** — ${p.status || "no status"}${p.horizon ? ` (${p.horizon})` : ""}`
      );
    }
    lines.push("");
  }
  if (decisions.length > 0) {
    lines.push("## Decisions");
    for (const d of decisions) {
      lines.push(`- **${d.title}** — ${d.status || "proposed"}`);
    }
    lines.push("");
  }
  if (openTasks.length > 0) {
    lines.push("## Open Tasks");
    for (const t of openTasks) {
      const details = [
        t.priority ? `priority: ${t.priority}` : "",
        t.assignee ? `assignee: ${t.assignee}` : "",
        t.due_date ? `due: ${t.due_date}` : "",
        t.project_title ? `project: ${t.project_title}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(`- [ ] ${t.title}${details ? ` _(${details})_` : ""}`);
    }
    lines.push("");
  }
  if (recentMeetings.length > 0) {
    lines.push("## Recent Meetings");
    for (const m of recentMeetings) {
      lines.push(`- **${m.title}**${m.date ? ` (${m.date})` : ""}`);
    }
    lines.push("");
  }

  return {
    entity: {
      id: entity.id,
      type: entity.type,
      title: entity.title,
      status: entity.status,
      updated_at: entity.updated_at,
      meta: entity.meta,
    },
    projects,
    decisions,
    recentMeetings,
    openTasks,
    markdown: lines.join("\n").trim(),
  };
}

export function hasSampleData(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM entities WHERE is_sample = 1 AND deleted_at IS NULL")
    .get() as { cnt: number };
  return row.cnt > 0;
}

export function clearSampleData(): { deletedEntities: number; deletedTasks: number } {
  const db = getDb();
  const sampleIds = db
    .prepare("SELECT id FROM entities WHERE is_sample = 1")
    .all() as Array<{ id: string }>;
  for (const row of sampleIds) {
    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(row.id);
  }
  const tasksRes = db.prepare("DELETE FROM tasks WHERE is_sample = 1").run();
  const entRes = db.prepare("DELETE FROM entities WHERE is_sample = 1").run();
  return {
    deletedEntities: entRes.changes,
    deletedTasks: tasksRes.changes,
  };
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

export function getStakeholderPrepBrief(
  stakeholderId: string
): StakeholderPrepBrief | null {
  const stakeholder = getEntity(stakeholderId);
  if (!stakeholder || stakeholder.type !== "stakeholder") {
    return null;
  }

  const nameLower = stakeholder.title.trim().toLowerCase();
  const allTasks = listTasks({ done: false });
  const assignedTasks = allTasks.filter((t) => {
    const assigneeLower = (t.assignee || "").trim().toLowerCase();
    if (!assigneeLower) return false;
    return (
      assigneeLower === nameLower ||
      assigneeLower.includes(nameLower) ||
      nameLower.includes(assigneeLower)
    );
  });

  const backlinks = getBacklinks(stakeholderId);
  const backlinkSourceIds = new Set(backlinks.map((b) => b.source_id));

  const decisions = listEntities({ type: "decision" });
  const pendingDecisions = decisions.filter((d) => {
    const isPending =
      d.status === "proposed" || d.status === "revisited" || !d.status;
    if (!isPending) return false;
    const inStakeholders = (d.meta.stakeholders || []).some(
      (s) => s.trim().toLowerCase() === nameLower
    );
    return (
      inStakeholders ||
      backlinkSourceIds.has(d.id) ||
      d.body.toLowerCase().includes(nameLower)
    );
  });

  const meetings = listEntities({ type: "meeting" });
  const recentMeetings = meetings
    .filter((m) => {
      const attended = (m.meta.attendees || []).some((a) => {
        const al = a.trim().toLowerCase();
        return al === nameLower || al.includes(nameLower) || nameLower.includes(al);
      });
      return attended || backlinkSourceIds.has(m.id);
    })
    .slice(0, 5)
    .map((meeting) => ({
      meeting,
      blockers: (meeting.meta.blockers || []).filter((b) => b.trim().length > 0),
      risks: (meeting.meta.risks || []).filter((r) => r.risk?.trim().length > 0),
    }));

  return {
    stakeholder,
    assignedTasks,
    pendingDecisions,
    recentMeetings,
    recentMentions: backlinks.slice(0, 10),
  };
}

export function exportAllMarkdown(): Array<{ path: string; content: string }> {
  const entities = listEntities();
  const tasks = listTasks();
  const files: Array<{ path: string; content: string }> = [];

  const folderMap: Record<EntityType, string> = {
    capture: "inbox",
    project: "projects",
    meeting: "meetings",
    decision: "decisions",
    stakeholder: "stakeholders",
    note: "notes",
  };

  for (const e of entities) {
    const slug = e.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || e.id;
    const frontmatter = [
      "---",
      `id: ${e.id}`,
      `type: ${e.type}`,
      `title: "${e.title.replace(/"/g, '\\"')}"`,
      e.status ? `status: ${e.status}` : null,
      e.horizon ? `horizon: ${e.horizon}` : null,
      e.quarter ? `quarter: ${e.quarter}` : null,
      e.tags && e.tags.length > 0 ? `tags: [${e.tags.join(", ")}]` : null,
      `updated_at: ${e.updated_at}`,
      "---",
      "",
    ]
      .filter((line) => line !== null)
      .join("\n");

    files.push({
      path: `${folderMap[e.type]}/${slug}.md`,
      content: `${frontmatter}# ${e.title}\n\n${e.body}\n`,
    });
  }

  const tasksMd = [
    "# Action Items",
    "",
    ...tasks.map(
      (t) =>
        `- [${t.done ? "x" : " "}] ${t.title}${t.assignee ? ` (@${t.assignee})` : ""}${t.due_date ? ` (due ${t.due_date})` : ""}${t.project_title ? ` — [[${t.project_title}]]` : ""}`
    ),
    "",
  ].join("\n");
  files.push({ path: "tasks.md", content: tasksMd });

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
  const links = db
    .prepare(
      "SELECT source_id, target_id, target_title, context_snippet FROM links ORDER BY source_id ASC, target_id ASC"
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

const VALID_ENTITY_TYPES = new Set<EntityType>([
  "capture",
  "project",
  "meeting",
  "decision",
  "stakeholder",
  "note",
]);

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

export function previewJsonImport(
  payload: JsonImportPayload
): ImportPreviewResult {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.entities)) {
    throw new Error("Invalid Waltz JSON: missing entities array.");
  }

  const db = getDb();
  const existingRows = db
    .prepare("SELECT id, type, title FROM entities WHERE deleted_at IS NULL")
    .all() as Array<{ id: string; type: EntityType; title: string }>;

  const existingById = new Map(existingRows.map((r) => [r.id, r]));
  const existingByTypeTitle = new Map<string, { id: string; title: string }>();
  for (const r of existingRows) {
    existingByTypeTitle.set(
      `${r.type}::${r.title.trim().toLowerCase()}`,
      { id: r.id, title: r.title }
    );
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
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.entities)) {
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
    if (!t || typeof t.id !== "string" || !t.id.trim() || typeof t.title !== "string") {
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

    const existingEntityIds = new Set(
      (
        db
          .prepare("SELECT id FROM entities WHERE deleted_at IS NULL")
          .all() as Array<{ id: string }>
      ).map((r) => r.id)
    );

    const upsertTask = db.prepare(`
      INSERT INTO tasks (
        id, title, done, source_entity_id, source_line_index, project_id, assignee, due_date, priority, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        created_at = excluded.created_at,
        updated_at = excluded.updated_at
    `);

    for (const t of tasksInput) {
      const mappedSource = t.source_entity_id
        ? idMap.get(t.source_entity_id) || t.source_entity_id
        : null;
      const mappedProject = t.project_id
        ? idMap.get(t.project_id) || t.project_id
        : null;
      const sourceId =
        mappedSource && existingEntityIds.has(mappedSource)
          ? mappedSource
          : null;
      const projectId =
        mappedProject && existingEntityIds.has(mappedProject)
          ? mappedProject
          : null;
      upsertTask.run(
        t.id,
        t.title,
        t.done ? 1 : 0,
        sourceId,
        t.source_line_index ?? null,
        projectId,
        t.assignee || "",
        t.due_date || "",
        t.priority || "medium",
        Number(t.is_sample || 0),
        t.created_at || now,
        t.updated_at || now
      );
    }

    for (const { targetId } of entitiesToWrite) {
      reindexEntity(db, targetId);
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

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface MergeStakeholdersResult {
  target: Entity;
  sourceTitle: string;
  tasksReassigned: number;
  entitiesUpdated: number;
}

/**
 * Losslessly merge `sourceId` stakeholder into `targetId` stakeholder:
 * - Preserves target metadata and fills missing fields from source
 * - Appends source notes/body if non-empty and distinct
 * - Reassigns tasks (assignee & source_entity_id), wiki-links, attendees, owners, and tags
 * - Reindexes all affected entities and removes the source stakeholder
 */
export function mergeStakeholders(
  sourceId: string,
  targetId: string
): MergeStakeholdersResult {
  if (!sourceId || !targetId || sourceId === targetId) {
    throw new Error("Select two different stakeholders to merge");
  }

  const db = getDb();
  const source = getEntity(sourceId);
  const target = getEntity(targetId);

  if (!source || source.type !== "stakeholder") {
    throw new Error("Source stakeholder not found");
  }
  if (!target || target.type !== "stakeholder") {
    throw new Error("Target stakeholder not found");
  }

  const now = new Date().toISOString();
  const sourceLower = source.title.trim().toLowerCase();
  const targetLower = target.title.trim().toLowerCase();
  const wikiLinkRe = new RegExp(
    `\\[\\[${escapeRegExp(source.title.trim())}\\]\\]`,
    "gi"
  );

  let tasksReassigned = 0;
  let entitiesUpdated = 0;

  const run = db.transaction(() => {
    // 1. Merge metadata (target wins for populated fields; fill blanks from source)
    const mergedMeta: EntityMeta = { ...source.meta };
    for (const [k, v] of Object.entries(target.meta)) {
      if (v !== undefined && v !== null && v !== "") {
        (mergedMeta as Record<string, unknown>)[k] = v;
      }
    }

    // 2. Merge body notes without losing content
    let mergedBody = target.body;
    const srcBodyTrimmed = source.body.trim();
    const tgtBodyTrimmed = target.body.trim();
    if (srcBodyTrimmed && srcBodyTrimmed !== tgtBodyTrimmed) {
      mergedBody = tgtBodyTrimmed
        ? `${target.body.trimEnd()}\n\n### Merged notes from ${source.title}\n${source.body}`
        : source.body;
    }

    db.prepare(
      "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
    ).run(mergedBody, JSON.stringify(mergedMeta), now, target.id);

    // 3. Copy tags from source to target
    db.prepare(
      "INSERT OR IGNORE INTO tags (entity_id, tag) SELECT ?, tag FROM tags WHERE entity_id = ?"
    ).run(target.id, source.id);

    // 4. Reassign tasks where assignee matches source title or source_entity_id matches source.id
    const assigneeRes = db
      .prepare(
        "UPDATE tasks SET assignee = ?, updated_at = ? WHERE LOWER(TRIM(assignee)) = ?"
      )
      .run(target.title, now, sourceLower);
    tasksReassigned += assigneeRes.changes;

    const srcTaskRes = db
      .prepare(
        "UPDATE tasks SET source_entity_id = ?, source_line_index = NULL, updated_at = ? WHERE source_entity_id = ?"
      )
      .run(target.id, now, source.id);
    tasksReassigned += srcTaskRes.changes;

    // 5. Update wiki-links, attendees, and owners in all other non-deleted entities
    const otherRows = db
      .prepare(
        "SELECT id, body, meta FROM entities WHERE id != ? AND deleted_at IS NULL"
      )
      .all(source.id) as Array<{ id: string; body: string; meta: string }>;

    const updateEntityStmt = db.prepare(
      "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
    );

    const toReindex = new Set<string>([target.id]);

    for (const row of otherRows) {
      let changed = false;
      let nextBody = row.body;
      if (wikiLinkRe.test(nextBody)) {
        wikiLinkRe.lastIndex = 0;
        nextBody = nextBody.replace(wikiLinkRe, `[[${target.title}]]`);
        changed = true;
      }

      let metaObj: EntityMeta = {};
      try {
        metaObj = JSON.parse(row.meta || "{}");
      } catch {
        metaObj = {};
      }

      if (Array.isArray(metaObj.attendees) && metaObj.attendees.length > 0) {
        const seen = new Set<string>();
        const nextAttendees: string[] = [];
        let attendeesChanged = false;
        for (const rawAtt of metaObj.attendees) {
          const att = rawAtt.trim();
          const attLower = att.toLowerCase();
          const mapped = attLower === sourceLower ? target.title : att;
          if (attLower === sourceLower) attendeesChanged = true;
          const mappedKey = mapped.toLowerCase();
          if (mapped && !seen.has(mappedKey)) {
            seen.add(mappedKey);
            nextAttendees.push(mapped);
          } else if (seen.has(mappedKey)) {
            attendeesChanged = true;
          }
        }
        if (attendeesChanged) {
          metaObj.attendees = nextAttendees;
          changed = true;
        }
      }

      if (
        typeof metaObj.owner === "string" &&
        metaObj.owner.trim().toLowerCase() === sourceLower
      ) {
        metaObj.owner = target.title;
        changed = true;
      }

      if (changed) {
        updateEntityStmt.run(nextBody, JSON.stringify(metaObj), now, row.id);
        toReindex.add(row.id);
        if (row.id !== target.id) {
          entitiesUpdated++;
        }
      }
    }

    // 6. Remove source stakeholder and its FTS entry (links/tags cascade)
    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(source.id);
    db.prepare("DELETE FROM entities WHERE id = ?").run(source.id);

    // 7. Reindex target and all updated entities
    for (const id of toReindex) {
      reindexEntity(db, id);
    }

    // Ensure targetLower isn't flagged unused if needed
    void targetLower;
  });

  run();

  const updatedTarget = getEntity(target.id)!;
  return {
    target: updatedTarget,
    sourceTitle: source.title,
    tasksReassigned,
    entitiesUpdated,
  };
}

export function mergeProjects(
  sourceId: string,
  targetId: string
): {
  target: Entity;
  sourceTitle: string;
  tasksReassigned: number;
  entitiesUpdated: number;
} {
  if (!sourceId || !targetId || sourceId === targetId) {
    throw new Error("Select two different projects to merge");
  }

  const db = getDb();
  const source = getEntity(sourceId);
  const target = getEntity(targetId);

  if (!source || source.type !== "project") {
    throw new Error("Source project not found");
  }
  if (!target || target.type !== "project") {
    throw new Error("Target project not found");
  }

  const now = new Date().toISOString();
  const wikiLinkRe = new RegExp(
    `\\[\\[${escapeRegExp(source.title.trim())}\\]\\]`,
    "gi"
  );

  let tasksReassigned = 0;
  let entitiesUpdated = 0;

  const run = db.transaction(() => {
    // 1. Merge metadata (target wins for populated fields; fill blanks from source)
    const mergedMeta: EntityMeta = { ...source.meta };
    for (const [k, v] of Object.entries(target.meta)) {
      if (v !== undefined && v !== null && v !== "") {
        (mergedMeta as Record<string, unknown>)[k] = v;
      }
    }
    if (
      mergedMeta.parentProjectId === target.id ||
      mergedMeta.parentProjectId === source.id
    ) {
      delete mergedMeta.parentProjectId;
    }

    // 2. Merge body notes
    let mergedBody = target.body;
    const srcBodyTrimmed = source.body.trim();
    const tgtBodyTrimmed = target.body.trim();
    if (srcBodyTrimmed && srcBodyTrimmed !== tgtBodyTrimmed) {
      mergedBody = tgtBodyTrimmed
        ? `${target.body.trimEnd()}\n\n### Merged notes from ${source.title}\n${source.body}`
        : source.body;
    }

    db.prepare(
      "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
    ).run(mergedBody, JSON.stringify(mergedMeta), now, target.id);

    // 3. Copy tags from source to target
    db.prepare(
      "INSERT OR IGNORE INTO tags (entity_id, tag) SELECT ?, tag FROM tags WHERE entity_id = ?"
    ).run(target.id, source.id);

    // 4. Reassign tasks linked via project_id or source_entity_id
    const projTaskRes = db
      .prepare(
        "UPDATE tasks SET project_id = ?, updated_at = ? WHERE project_id = ?"
      )
      .run(target.id, now, source.id);
    tasksReassigned += projTaskRes.changes;

    const srcTaskRes = db
      .prepare(
        "UPDATE tasks SET source_entity_id = ?, source_line_index = NULL, updated_at = ? WHERE source_entity_id = ?"
      )
      .run(target.id, now, source.id);
    tasksReassigned += srcTaskRes.changes;

    // 5. Reassign projectId, parentProjectId, and [[wiki-links]] across all other entities
    const otherRows = db
      .prepare(
        "SELECT id, body, meta FROM entities WHERE id != ? AND deleted_at IS NULL"
      )
      .all(source.id) as Array<{ id: string; body: string; meta: string }>;

    const updateEntityStmt = db.prepare(
      "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
    );

    const toReindex = new Set<string>([target.id]);

    for (const row of otherRows) {
      let changed = false;
      let nextBody = row.body;
      if (wikiLinkRe.test(nextBody)) {
        wikiLinkRe.lastIndex = 0;
        nextBody = nextBody.replace(wikiLinkRe, `[[${target.title}]]`);
        changed = true;
      }

      let metaObj: EntityMeta = {};
      try {
        metaObj = JSON.parse(row.meta || "{}");
      } catch {
        metaObj = {};
      }

      if (metaObj.projectId === source.id) {
        metaObj.projectId = target.id;
        changed = true;
      }

      if (metaObj.parentProjectId === source.id) {
        metaObj.parentProjectId = target.id;
        changed = true;
      }

      if (changed) {
        updateEntityStmt.run(nextBody, JSON.stringify(metaObj), now, row.id);
        toReindex.add(row.id);
        if (row.id !== target.id) {
          entitiesUpdated++;
        }
      }
    }

    // 6. Remove source project and its FTS entry
    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(source.id);
    db.prepare("DELETE FROM entities WHERE id = ?").run(source.id);

    // 7. Reindex target and all updated entities
    for (const id of toReindex) {
      reindexEntity(db, id);
    }
  });

  run();

  const updatedTarget = getEntity(target.id)!;
  return {
    target: updatedTarget,
    sourceTitle: source.title,
    tasksReassigned,
    entitiesUpdated,
  };
}
