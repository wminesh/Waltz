import type Database from "better-sqlite3";
import crypto from "node:crypto";
import {
  cleanTaskTitle,
  extractCheckboxTasks,
  extractTags,
  extractWikiLinks,
} from "../parser";
import type { Entity } from "../types";
import { rowToEntity } from "./helpers";

export interface ReindexOptions {
  /** Extra explicit tags (e.g. from JSON import or merge) to preserve alongside extracted #tags */
  extraTags?: string[];
  /** Skip markdown checkbox task synchronization (e.g. during JSON restore where tasks are imported directly) */
  skipTaskSync?: boolean;
}

export function reindexEntity(
  db: Database.Database,
  entityId: string,
  options?: ReindexOptions
) {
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
  if (entity.meta.updates?.length) {
    for (const upd of entity.meta.updates) {
      if (upd.body) metaTextParts.push(upd.body);
      if (upd.tag) metaTextParts.push(upd.tag);
      if (upd.changes?.length) {
        metaTextParts.push(
          upd.changes.map((c) => `${c.field} ${c.from} ${c.to}`).join(" ")
        );
      }
    }
  }

  const combinedText = [entity.title, entity.body, ...metaTextParts].join("\n");

  // 1. Reindex tags (merge extracted #tags with any explicit extraTags)
  const tagSet = new Set<string>(extractTags(combinedText));
  if (options?.extraTags) {
    for (const t of options.extraTags) {
      const normalized = t.replace(/^#/, "").trim().toLowerCase();
      if (normalized) tagSet.add(normalized);
    }
  }
  const allTags = Array.from(tagSet);
  db.prepare("DELETE FROM tags WHERE entity_id = ?").run(entityId);
  const insertTag = db.prepare(
    "INSERT OR IGNORE INTO tags (entity_id, tag) VALUES (?, ?)"
  );
  for (const tag of allTags) {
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
    allTags.join(" "),
    metaTextParts.join(" ")
  );

  // 3. Reindex wiki-links & structured entity references
  db.prepare("DELETE FROM links WHERE source_id = ?").run(entityId);
  const allTargets = db
    .prepare("SELECT id, title, type FROM entities WHERE id != ? AND deleted_at IS NULL")
    .all(entityId) as Array<{ id: string; title: string; type: string }>;
  const titleToTarget = new Map<
    string,
    { id: string; title: string; type: string }
  >();
  const idToTarget = new Map<
    string,
    { id: string; title: string; type: string }
  >();
  for (const t of allTargets) {
    titleToTarget.set(t.title.toLowerCase(), t);
    idToTarget.set(t.id, t);
  }

  const insertLink = db.prepare(
    "INSERT OR IGNORE INTO links (source_id, target_id, target_title, context_snippet) VALUES (?, ?, ?, ?)"
  );

  const restrictStakeholderWikiLinks =
    entity.type === "meeting" ||
    entity.type === "project" ||
    entity.type === "decision";

  const wikiLinks = extractWikiLinks(combinedText);
  for (const wl of wikiLinks) {
    const target = titleToTarget.get(wl.title.toLowerCase());
    if (
      target &&
      !(restrictStakeholderWikiLinks && target.type === "stakeholder")
    ) {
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

  if (entity.meta.meetingId) {
    const mtg = idToTarget.get(entity.meta.meetingId);
    if (mtg) {
      insertLink.run(
        entityId,
        mtg.id,
        mtg.title,
        `Linked meeting: ${mtg.title}`
      );
    }
  }

  for (const name of [
    ...(entity.meta.attendees || []),
    ...(entity.meta.stakeholders || []),
    ...(entity.type === "project" && entity.meta.owner
      ? [entity.meta.owner]
      : []),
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
    !options?.skipTaskSync &&
    (entity.type === "meeting" ||
      entity.type === "note" ||
      entity.type === "capture" ||
      entity.type === "project")
  ) {
    syncMarkdownTasks(db, entity);
  }
}

/**
 * Resolve any existing entities that already reference `targetTitle` via [[wiki-links]]
 * or structured metadata, and keep `links.target_title` synchronized on rename.
 */
export function refreshIncomingLinksForEntity(
  db: Database.Database,
  entityId: string,
  title: string,
  previousTitle?: string
) {
  // Update cached target_title on existing links if entity was renamed
  if (previousTitle && previousTitle !== title) {
    db.prepare("UPDATE links SET target_title = ? WHERE target_id = ?").run(
      title,
      entityId
    );
  }

  const targetRow = db
    .prepare("SELECT type FROM entities WHERE id = ?")
    .get(entityId) as { type: string } | undefined;
  const targetType = targetRow?.type || "";

  // Find entities referencing [[title]] that do not yet have a link row to entityId
  const candidates = db
    .prepare(
      `SELECT id, type, title, body, meta FROM entities
       WHERE id != ? AND deleted_at IS NULL
         AND (LOWER(body) LIKE ? OR LOWER(meta) LIKE ?)`
    )
    .all(
      entityId,
      `%[[${title.toLowerCase()}%`,
      `%${title.toLowerCase()}%`
    ) as Array<{
    id: string;
    type: string;
    title: string;
    body: string;
    meta: string;
  }>;

  if (candidates.length === 0) return;

  const insertLink = db.prepare(
    "INSERT OR IGNORE INTO links (source_id, target_id, target_title, context_snippet) VALUES (?, ?, ?, ?)"
  );
  const titleLower = title.toLowerCase();

  for (const c of candidates) {
    const restrictStakeholderWikiLinks =
      targetType === "stakeholder" &&
      (c.type === "meeting" || c.type === "project" || c.type === "decision");

    if (!restrictStakeholderWikiLinks) {
      const wikiLinks = extractWikiLinks(`${c.body}\n${c.meta}`);
      const match = wikiLinks.find(
        (wl) => wl.title.toLowerCase() === titleLower
      );
      if (match) {
        insertLink.run(c.id, entityId, title, match.snippet);
        continue;
      }
    }
    try {
      const meta = JSON.parse(c.meta || "{}") as {
        owner?: string;
        attendees?: string[];
        stakeholders?: string[];
      };
      const names = [
        ...(meta.attendees || []),
        ...(meta.stakeholders || []),
        ...(c.type === "project" && meta.owner ? [meta.owner] : []),
      ];
      if (
        names.some(
          (n) => n.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase() === titleLower
        )
      ) {
        insertLink.run(c.id, entityId, title, `Involved: ${title}`);
      }
    } catch {
      // Ignore malformed meta JSON
    }
  }
}

/**
 * Synchronize markdown `- [ ]` / `- [x]` lines with the `tasks` table.
 * Matches existing tasks by line index first, then falls back to normalized title
 * matching so inserting/deleting lines above checkboxes preserves task IDs,
 * assignees, due dates, priorities, and `updated_at` timestamps.
 */
export function syncMarkdownTasks(db: Database.Database, entity: Entity) {
  const parsed = extractCheckboxTasks(entity.body);
  const existing = db
    .prepare(
      "SELECT * FROM tasks WHERE source_entity_id = ? AND source_line_index IS NOT NULL ORDER BY source_line_index ASC"
    )
    .all(entity.id) as Array<Record<string, unknown>>;

  const unmatchedExisting = new Map<string, Record<string, unknown>>();
  const byLine = new Map<number, Record<string, unknown>>();
  const byNormalizedTitle = new Map<string, Array<Record<string, unknown>>>();

  for (const row of existing) {
    const id = row.id as string;
    unmatchedExisting.set(id, row);
    byLine.set(Number(row.source_line_index), row);
    const normTitle = cleanTaskTitle(row.title as string).toLowerCase();
    const bucket = byNormalizedTitle.get(normTitle) || [];
    bucket.push(row);
    byNormalizedTitle.set(normTitle, bucket);
  }

  const now = new Date().toISOString();
  const matchedAssignments = new Map<number, Record<string, unknown>>();

  // Pass 1: exact match on both lineIndex AND normalized title (unchanged positions)
  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    const normTitle = cleanTaskTitle(item.title).toLowerCase();
    const atLine = byLine.get(item.lineIndex);
    if (
      atLine &&
      unmatchedExisting.has(atLine.id as string) &&
      cleanTaskTitle(atLine.title as string).toLowerCase() === normTitle
    ) {
      matchedAssignments.set(i, atLine);
      unmatchedExisting.delete(atLine.id as string);
    }
  }

  // Pass 2: match shifted checkboxes by normalized title (preserves metadata on line shifts!)
  for (let i = 0; i < parsed.length; i++) {
    if (matchedAssignments.has(i)) continue;
    const item = parsed[i];
    const normTitle = cleanTaskTitle(item.title).toLowerCase();
    const bucket = byNormalizedTitle.get(normTitle) || [];
    const candidate = bucket.find((r) => unmatchedExisting.has(r.id as string));
    if (candidate) {
      matchedAssignments.set(i, candidate);
      unmatchedExisting.delete(candidate.id as string);
    }
  }

  // Pass 3: match in-place edited checkbox titles that stayed on the same lineIndex
  for (let i = 0; i < parsed.length; i++) {
    if (matchedAssignments.has(i)) continue;
    const item = parsed[i];
    const atLine = byLine.get(item.lineIndex);
    if (atLine && unmatchedExisting.has(atLine.id as string)) {
      matchedAssignments.set(i, atLine);
      unmatchedExisting.delete(atLine.id as string);
    }
  }

  const updateFull = db.prepare(
    "UPDATE tasks SET title = ?, done = ?, source_line_index = ?, archived_at = ?, updated_at = ? WHERE id = ?"
  );
  const updateLineOnly = db.prepare(
    "UPDATE tasks SET source_line_index = ? WHERE id = ?"
  );
  const insertTask = db.prepare(
    `INSERT INTO tasks (
      id, title, done, source_entity_id, source_line_index,
      project_id, assignee, due_date, priority, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, '', 'medium', ?, ?, ?)`
  );

  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    const prev = matchedAssignments.get(i);
    if (prev) {
      const prevDone = Boolean(prev.done);
      const titleChanged = (prev.title as string) !== item.title;
      const doneChanged = prevDone !== item.done;
      const lineChanged = Number(prev.source_line_index) !== item.lineIndex;

      if (titleChanged || doneChanged) {
        const nextArchivedAt =
          !item.done ? null : ((prev.archived_at as string | null) ?? null);
        updateFull.run(
          item.title,
          item.done ? 1 : 0,
          item.lineIndex,
          nextArchivedAt,
          now,
          prev.id as string
        );
      } else if (lineChanged) {
        // Preserve updated_at so shifting lines doesn't reset auto-archive timer
        updateLineOnly.run(item.lineIndex, prev.id as string);
      }
    } else {
      const inferredProjectId =
        entity.type === "project" ? entity.id : entity.meta.projectId || null;
      insertTask.run(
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

  // Delete tasks whose checkbox lines were removed from markdown
  const deleteStmt = db.prepare("DELETE FROM tasks WHERE id = ?");
  for (const id of unmatchedExisting.keys()) {
    deleteStmt.run(id);
  }
}
