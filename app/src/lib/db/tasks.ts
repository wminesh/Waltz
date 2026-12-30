import type Database from "better-sqlite3";
import crypto from "node:crypto";
import {
  removeCheckboxLine,
  toggleCheckboxLine,
  updateCheckboxLineTitle,
} from "../parser";
import type { EntityType, TaskItem } from "../types";
import { getDb } from "./connection";
import { getEntity } from "./entities";
import { escapeLike, rowToTask, VALID_TASK_PRIORITIES } from "./helpers";
import { reindexEntity } from "./indexing";

export const TASK_ARCHIVE_DAYS = 5;

const TASK_SELECT = `
  SELECT t.id,
         t.title,
         t.done,
         t.source_entity_id,
         t.source_line_index,
         CASE
           WHEN t.project_id IS NOT NULL AND proj.id IS NULL THEN NULL
           ELSE t.project_id
         END as project_id,
         t.assignee,
         t.due_date,
         t.priority,
         t.is_sample,
         t.archived_at,
         t.created_at,
         t.updated_at,
         src.title as source_entity_title,
         src.type as source_entity_type,
         proj.title as project_title
  FROM tasks t
  LEFT JOIN entities src ON src.id = t.source_entity_id
  LEFT JOIN entities proj ON proj.id = t.project_id AND proj.deleted_at IS NULL
`;

export function archiveOldDoneTasks(
  db: Database.Database = getDb(),
  maxAgeDays = TASK_ARCHIVE_DAYS
): number {
  const cutoff = new Date(
    Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
  ).toISOString();

  // Avoid acquiring a SQLite write lock when no done tasks qualify for archiving
  const candidate = db
    .prepare(
      `SELECT 1 FROM tasks
       WHERE done = 1 AND archived_at IS NULL AND updated_at <= ?
       LIMIT 1`
    )
    .get(cutoff);
  if (!candidate) return 0;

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

export function getTaskById(id: string): TaskItem | null {
  const db = getDb();
  const row = db
    .prepare(`${TASK_SELECT} WHERE t.id = ?`)
    .get(id) as Record<string, unknown> | undefined;
  return row ? rowToTask(row) : null;
}

export function listTasks(filters?: {
  done?: boolean;
  project_id?: string;
  source_entity_id?: string;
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
  if (filters?.source_entity_id) {
    clauses.push("t.source_entity_id = ?");
    params.push(filters.source_entity_id);
  }
  if (filters?.assignee) {
    clauses.push("LOWER(t.assignee) LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(filters.assignee.toLowerCase())}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `${TASK_SELECT}
       ${where}
       ORDER BY t.done ASC,
                CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                t.created_at DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map(rowToTask);
}

/**
 * Targeted query for tasks belonging to a specific entity (by source, project, or stakeholder assignee).
 */
export function listTasksForEntity(
  entityId: string,
  entityType: EntityType,
  entityTitle: string
): TaskItem[] {
  const db = getDb();
  archiveOldDoneTasks(db);

  const clauses: string[] = [
    "(src.id IS NULL OR src.deleted_at IS NULL)",
    "t.archived_at IS NULL",
  ];
  const params: unknown[] = [];

  if (entityType === "stakeholder") {
    clauses.push(
      "(t.source_entity_id = ? OR t.project_id = ? OR LOWER(TRIM(t.assignee)) = ?)"
    );
    params.push(entityId, entityId, entityTitle.trim().toLowerCase());
  } else {
    clauses.push("(t.source_entity_id = ? OR t.project_id = ?)");
    params.push(entityId, entityId);
  }

  const rows = db
    .prepare(
      `${TASK_SELECT}
       WHERE ${clauses.join(" AND ")}
       ORDER BY t.done ASC,
                CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                t.created_at DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return rows.map(rowToTask);
}

export function createTask(input: {
  title: string;
  source_entity_id?: string | null;
  project_id?: string | null;
  assignee?: string;
  due_date?: string;
  priority?: "low" | "medium" | "high";
}): TaskItem {
  const db = getDb();
  const title = input.title.trim();
  if (!title) {
    throw new Error("Task title is required");
  }
  const priority =
    input.priority && VALID_TASK_PRIORITIES.has(input.priority)
      ? input.priority
      : "medium";

  let sourceEntityId: string | null = null;
  if (input.source_entity_id) {
    const src = db
      .prepare(
        "SELECT id, type FROM entities WHERE id = ? AND deleted_at IS NULL"
      )
      .get(input.source_entity_id) as { id: string; type: string } | undefined;
    if (src && src.type !== "decision") {
      sourceEntityId = input.source_entity_id;
    }
  }

  let projectId: string | null = null;
  if (input.project_id) {
    const exists = db
      .prepare("SELECT id FROM entities WHERE id = ? AND deleted_at IS NULL")
      .get(input.project_id);
    if (exists) {
      projectId = input.project_id;
    }
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tasks (
      id, title, done, source_entity_id, source_line_index,
      project_id, assignee, due_date, priority, is_sample, created_at, updated_at
    ) VALUES (?, ?, 0, ?, NULL, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    title,
    sourceEntityId,
    projectId,
    (input.assignee || "").trim(),
    (input.due_date || "").trim(),
    priority,
    now,
    now
  );

  return getTaskById(id)!;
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
    patch.title !== undefined
      ? patch.title.trim() || (existing.title as string)
      : (existing.title as string);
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
    patch.priority !== undefined && VALID_TASK_PRIORITIES.has(patch.priority)
      ? patch.priority
      : (existing.priority as "low" | "medium" | "high");
  const nextArchivedAt =
    patch.archived_at !== undefined
      ? patch.archived_at
      : patch.done === false
        ? null
        : ((existing.archived_at as string) || null);

  const run = db.transaction(() => {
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
      (patch.done !== undefined || patch.title !== undefined) &&
      existing.source_entity_id &&
      existing.source_line_index !== null &&
      existing.source_line_index !== undefined
    ) {
      const src = getEntity(existing.source_entity_id as string);
      if (src) {
        const lineIdx = Number(existing.source_line_index);
        let updatedBody = src.body;
        if (patch.done !== undefined) {
          updatedBody = toggleCheckboxLine(updatedBody, lineIdx, patch.done);
        }
        if (patch.title !== undefined && nextTitle !== (existing.title as string)) {
          updatedBody = updateCheckboxLineTitle(updatedBody, lineIdx, nextTitle);
        }
        if (updatedBody !== src.body) {
          db.prepare(
            "UPDATE entities SET body = ?, updated_at = ? WHERE id = ?"
          ).run(updatedBody, now, src.id);
          reindexEntity(db, src.id);
        }
      }
    }
  });

  run();
  return getTaskById(id);
}

export function deleteTask(id: string): boolean {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM tasks WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) return false;

  return db.transaction(() => {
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
  })();
}
