import type { EntityType, SearchResult, TaskItem } from "../types";
import { getDb } from "./connection";
import { listEntities } from "./entities";
import { escapeLike, getTagsMap, rowToTask } from "./helpers";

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
        snippet: (e.body || e.meta.summary || e.meta.decision || "").slice(0, 140),
        status: e.status,
        tags: e.tags || [],
        updated_at: e.updated_at,
      }));
  }

  // Build safe FTS5 prefix query
  const tokens = trimmed
    .replace(/["'*()\\]/g, " ")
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

  try {
    // Column -1 tells FTS5 to pick the best-matching column across title, body, tags_text, meta_text
    const rows = db
      .prepare(
        `SELECT e.id, e.type, e.title, e.status, e.updated_at,
                snippet(entities_fts, -1, '', '', '...', 18) as snippet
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
  } catch {
    return [];
  }
}

export function searchTasks(query: string, limit = 15): TaskItem[] {
  const db = getDb();
  const trimmed = query.trim().toLowerCase();
  const clauses: string[] = ["(src.id IS NULL OR src.deleted_at IS NULL)"];
  const params: unknown[] = [];

  if (trimmed) {
    clauses.push(
      "(LOWER(t.title) LIKE ? ESCAPE '\\' OR LOWER(t.assignee) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(proj.title, '')) LIKE ? ESCAPE '\\')"
    );
    const pat = `%${escapeLike(trimmed)}%`;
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

  return rows.map(rowToTask);
}
