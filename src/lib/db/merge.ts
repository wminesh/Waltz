import type { Entity, EntityMeta } from "../types";
import { getDb } from "./connection";
import { getEntity } from "./entities";
import { escapeRegExp } from "./helpers";
import { reindexEntity } from "./indexing";

export interface MergeEntitiesResult {
  target: Entity;
  sourceTitle: string;
  tasksReassigned: number;
  entitiesUpdated: number;
}

export type MergeStakeholdersResult = MergeEntitiesResult;
export type MergeProjectsResult = MergeEntitiesResult;

/**
 * Rewrites `[[Source]]` and `[[Source|Alias]]` wiki-links to point to `targetTitle`
 * while preserving any `|Alias` display text.
 */
function rewriteWikiLinks(
  text: string,
  sourceTitle: string,
  targetTitle: string
): { next: string; changed: boolean } {
  const re = new RegExp(
    `\\[\\[${escapeRegExp(sourceTitle.trim())}(\\|[^[\\]]+)?\\]\\]`,
    "gi"
  );
  let changed = false;
  const next = text.replace(re, (_match, alias?: string) => {
    changed = true;
    return `[[${targetTitle}${alias || ""}]]`;
  });
  return { next, changed };
}

function remapNameArray(
  list: string[] | undefined,
  sourceLower: string,
  targetTitle: string
): { next: string[]; changed: boolean } {
  if (!Array.isArray(list) || list.length === 0) {
    return { next: list || [], changed: false };
  }
  const seen = new Set<string>();
  const next: string[] = [];
  let changed = false;

  for (const raw of list) {
    const cleaned = raw.replace(/^\[\[|\]\]$/g, "").trim();
    const cleanedLower = cleaned.toLowerCase();
    const mapped = cleanedLower === sourceLower ? targetTitle : raw.trim();
    if (cleanedLower === sourceLower) changed = true;

    const dedupeKey = mapped.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase();
    if (dedupeKey && !seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      next.push(mapped);
    } else if (seen.has(dedupeKey)) {
      changed = true;
    }
  }

  return { next, changed };
}

function mergeEntityBodies(source: Entity, target: Entity): string {
  const srcTrimmed = source.body.trim();
  const tgtTrimmed = target.body.trim();
  if (!srcTrimmed || srcTrimmed === tgtTrimmed) {
    return target.body;
  }
  return tgtTrimmed
    ? `${target.body.trimEnd()}\n\n### Merged notes from ${source.title}\n${source.body}`
    : source.body;
}

function mergeEntityMeta(
  source: Entity,
  target: Entity,
  skipSourceKeys: string[] = []
): EntityMeta {
  const skip = new Set(skipSourceKeys);
  const mergedMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(source.meta)) {
    if (!skip.has(k) && v !== undefined && v !== null && v !== "") {
      mergedMeta[k] = v;
    }
  }
  for (const [k, v] of Object.entries(target.meta)) {
    if (v !== undefined && v !== null && v !== "") {
      mergedMeta[k] = v;
    }
  }
  return mergedMeta as EntityMeta;
}

/**
 * Losslessly merge `sourceId` stakeholder into `targetId` stakeholder:
 * - Preserves target metadata and fills missing fields from source
 * - Appends source notes/body if non-empty and distinct
 * - Preserves source-only tags across reindexing
 * - Reassigns tasks (assignee & source_entity_id), wiki-links (including aliases),
 *   attendees, decision stakeholders, and owners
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
  const affectedTaskIds = new Set<string>();
  let entitiesUpdated = 0;

  const run = db.transaction(() => {
    const mergedMeta = mergeEntityMeta(source, target);
    const mergedBody = mergeEntityBodies(source, target);
    const preservedTags = Array.from(
      new Set([...(source.tags || []), ...(target.tags || [])])
    );

    db.prepare(
      "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
    ).run(mergedBody, JSON.stringify(mergedMeta), now, target.id);

    // Reassign tasks (deduplicating count across assignee + source_entity_id)
    const assigneeMatches = db
      .prepare(
        "SELECT id FROM tasks WHERE LOWER(TRIM(assignee)) = ?"
      )
      .all(sourceLower) as Array<{ id: string }>;
    for (const r of assigneeMatches) affectedTaskIds.add(r.id);

    db.prepare(
      "UPDATE tasks SET assignee = ?, updated_at = ? WHERE LOWER(TRIM(assignee)) = ?"
    ).run(target.title, now, sourceLower);

    const srcTaskMatches = db
      .prepare("SELECT id FROM tasks WHERE source_entity_id = ?")
      .all(source.id) as Array<{ id: string }>;
    for (const r of srcTaskMatches) affectedTaskIds.add(r.id);

    db.prepare(
      "UPDATE tasks SET source_entity_id = ?, source_line_index = NULL, updated_at = ? WHERE source_entity_id = ?"
    ).run(target.id, now, source.id);

    // Update wiki-links, attendees, decision stakeholders, and owners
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
      const bodyResult = rewriteWikiLinks(row.body, source.title, target.title);
      const nextBody = bodyResult.next;
      if (bodyResult.changed) changed = true;

      let metaObj: EntityMeta = {};
      try {
        metaObj = JSON.parse(row.meta || "{}");
      } catch {
        metaObj = {};
      }

      const attRes = remapNameArray(
        metaObj.attendees,
        sourceLower,
        target.title
      );
      if (attRes.changed) {
        metaObj.attendees = attRes.next;
        changed = true;
      }

      const stkRes = remapNameArray(
        metaObj.stakeholders,
        sourceLower,
        target.title
      );
      if (stkRes.changed) {
        metaObj.stakeholders = stkRes.next;
        changed = true;
      }

      if (typeof metaObj.owner === "string") {
        const ownerClean = metaObj.owner
          .replace(/^\[\[|\]\]$/g, "")
          .trim()
          .toLowerCase();
        if (ownerClean === sourceLower) {
          metaObj.owner = metaObj.owner.trim().startsWith("[[")
            ? `[[${target.title}]]`
            : target.title;
          changed = true;
        }
      }

      if (changed) {
        updateEntityStmt.run(nextBody, JSON.stringify(metaObj), now, row.id);
        toReindex.add(row.id);
        if (row.id !== target.id) {
          entitiesUpdated++;
        }
      }
    }

    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(source.id);
    db.prepare("DELETE FROM entities WHERE id = ?").run(source.id);

    for (const id of toReindex) {
      reindexEntity(
        db,
        id,
        id === target.id ? { extraTags: preservedTags } : undefined
      );
    }
  });

  run();

  return {
    target: getEntity(target.id)!,
    sourceTitle: source.title,
    tasksReassigned: affectedTaskIds.size,
    entitiesUpdated,
  };
}

/**
 * Losslessly merge `sourceId` project into `targetId` project:
 * - Preserves target metadata & top-level status (does not inherit source's parentProjectId)
 * - Appends source notes/body and preserves source-only tags
 * - Reassigns tasks, decisions, meetings, thin slices, and [[wiki-links]]
 */
export function mergeProjects(
  sourceId: string,
  targetId: string
): MergeProjectsResult {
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
  const affectedTaskIds = new Set<string>();
  let entitiesUpdated = 0;

  const run = db.transaction(() => {
    // Do not inherit source's parentProjectId onto a top-level target project
    const mergedMeta = mergeEntityMeta(source, target, ["parentProjectId"]);
    if (
      mergedMeta.parentProjectId === target.id ||
      mergedMeta.parentProjectId === source.id
    ) {
      delete mergedMeta.parentProjectId;
    }

    const mergedBody = mergeEntityBodies(source, target);
    const preservedTags = Array.from(
      new Set([...(source.tags || []), ...(target.tags || [])])
    );

    db.prepare(
      "UPDATE entities SET body = ?, meta = ?, updated_at = ? WHERE id = ?"
    ).run(mergedBody, JSON.stringify(mergedMeta), now, target.id);

    // Reassign tasks (deduplicated count)
    const projMatches = db
      .prepare("SELECT id FROM tasks WHERE project_id = ?")
      .all(source.id) as Array<{ id: string }>;
    for (const r of projMatches) affectedTaskIds.add(r.id);

    db.prepare(
      "UPDATE tasks SET project_id = ?, updated_at = ? WHERE project_id = ?"
    ).run(target.id, now, source.id);

    const srcMatches = db
      .prepare("SELECT id FROM tasks WHERE source_entity_id = ?")
      .all(source.id) as Array<{ id: string }>;
    for (const r of srcMatches) affectedTaskIds.add(r.id);

    db.prepare(
      "UPDATE tasks SET source_entity_id = ?, source_line_index = NULL, updated_at = ? WHERE source_entity_id = ?"
    ).run(target.id, now, source.id);

    // Reassign projectId, parentProjectId, and [[wiki-links]] across all other entities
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
      const bodyResult = rewriteWikiLinks(row.body, source.title, target.title);
      const nextBody = bodyResult.next;
      if (bodyResult.changed) changed = true;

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

    db.prepare("DELETE FROM entities_fts WHERE entity_id = ?").run(source.id);
    db.prepare("DELETE FROM entities WHERE id = ?").run(source.id);

    for (const id of toReindex) {
      reindexEntity(
        db,
        id,
        id === target.id ? { extraTags: preservedTags } : undefined
      );
    }
  });

  run();

  return {
    target: getEntity(target.id)!,
    sourceTitle: source.title,
    tasksReassigned: affectedTaskIds.size,
    entitiesUpdated,
  };
}
