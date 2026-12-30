import JSZip from "jszip";
import { normalizeFlexibleJsonPayload } from "./json-normalizer";
import { parseMeetingReport } from "./meeting-report-parser";
import {
  cleanTaskTitle,
  extractCheckboxTasks,
  extractTags,
  extractWikiLinks,
} from "./parser";
import { mergeMetaPatch } from "./db/helpers";
import { applyProjectMovementTracking } from "./project-updates";
import { SEED_ENTITIES } from "./seed-data";
import { getBasePath, isStaticMode } from "./static-mode";
import type {
  DecisionStatus,
  Entity,
  EntityBriefing,
  EntityLink,
  EntityMeta,
  EntityType,
  GraphData,
  GraphEdge,
  GraphEdgeKind,
  GraphNode,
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

const DB_NAME = "waltz-static-workspace";
const DB_VERSION = 1;
const STORE_NAME = "state";
const STATE_KEY = "workspace";

interface PersistedState {
  entities: Entity[];
  tasks: TaskItem[];
  initialized: boolean;
  updatedAt: string;
}

let cachedState: PersistedState | null = null;
let loadPromise: Promise<PersistedState> | null = null;
let fetchInstalled = false;

function uid(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultStatusForType(type: EntityType): string {
  switch (type) {
    case "project":
      return "planned";
    case "decision":
      return "proposed";
    case "capture":
      return "unprocessed";
    case "stakeholder":
      return "active";
    default:
      return "";
  }
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readFromIdb(): Promise<PersistedState | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as PersistedState) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeToIdb(state: PersistedState): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IDB quota/private-mode failures gracefully; in-memory cache still works
  }
}

function stripMarkdown(md: string): string {
  return cleanTaskTitle(md.replace(/^#+\s+/gm, "").replace(/\s+/g, " "));
}

function extractEntityTags(entity: Entity): string[] {
  const parts = [
    entity.title,
    entity.body,
    entity.meta?.summary || "",
    entity.meta?.context || "",
    entity.meta?.decision || "",
    entity.meta?.rationale || "",
  ];
  return extractTags(parts.join("\n"));
}

function syncCheckboxesForEntity(state: PersistedState, entity: Entity) {
  const checkboxes = extractCheckboxTasks(entity.body);
  const activeEntities = state.entities.filter((e) => !e.deleted_at);
  const projects = activeEntities.filter((e) => e.type === "project");
  const stakeholders = activeEntities.filter((e) => e.type === "stakeholder");

  const existingByLine = new Map<number, TaskItem>();
  for (const t of state.tasks) {
    if (t.source_entity_id === entity.id && t.source_line_index !== null) {
      existingByLine.set(t.source_line_index, t);
    }
  }

  const seenLines = new Set<number>();
  const now = new Date().toISOString();

  for (const cb of checkboxes) {
    seenLines.add(cb.lineIndex);
    const cleaned = cb.title;
    if (!cleaned) continue;

    let inferredProjectId: string | null =
      entity.type === "project"
        ? entity.id
        : typeof entity.meta?.projectId === "string" && entity.meta.projectId
          ? entity.meta.projectId
          : null;

    let inferredAssignee = "";
    if (cb.firstMention) {
      const lower = cb.firstMention.toLowerCase();
      const matchedProj = projects.find((p) => p.title.toLowerCase() === lower);
      if (matchedProj && !inferredProjectId) {
        inferredProjectId = matchedProj.id;
      }
      const matchedStk = stakeholders.find(
        (s) => s.title.toLowerCase() === lower
      );
      if (matchedStk && !inferredAssignee) {
        inferredAssignee = matchedStk.title;
      }
    }

    const existing = existingByLine.get(cb.lineIndex);
    if (existing) {
      existing.title = cleaned;
      existing.done = cb.done;
      if (!existing.project_id && inferredProjectId) {
        existing.project_id = inferredProjectId;
      }
      if (!existing.assignee && inferredAssignee) {
        existing.assignee = inferredAssignee;
      }
      existing.updated_at = now;
    } else {
      state.tasks.push({
        id: uid("tsk"),
        title: cleaned,
        done: cb.done,
        source_entity_id: entity.id,
        source_line_index: cb.lineIndex,
        project_id: inferredProjectId,
        assignee: inferredAssignee,
        due_date: "",
        priority: "medium",
        is_sample: entity.is_sample,
        archived_at: null,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // Remove tasks whose markdown line no longer exists
  state.tasks = state.tasks.filter(
    (t) =>
      t.source_entity_id !== entity.id ||
      t.source_line_index === null ||
      seenLines.has(t.source_line_index)
  );
}

function createInitialSeedState(): PersistedState {
  const baseTime = Date.now();
  const iso = (offsetHours: number) =>
    new Date(baseTime - offsetHours * 3600 * 1000).toISOString();

  const entities: Entity[] = SEED_ENTITIES.map((item) => {
    const ts = iso(item.offsetHours);
    const e: Entity = {
      id: item.id,
      type: item.type,
      title: item.title,
      body: item.body,
      status: item.status,
      horizon: item.horizon,
      quarter: item.quarter,
      meta: { ...item.meta },
      is_sample: 1,
      deleted_at: null,
      created_at: ts,
      updated_at: ts,
    };
    e.tags = extractEntityTags(e);
    return e;
  });

  const state: PersistedState = {
    entities,
    tasks: [],
    initialized: true,
    updatedAt: new Date().toISOString(),
  };

  for (const e of state.entities) {
    syncCheckboxesForEntity(state, e);
  }
  return state;
}

async function ensureState(): Promise<PersistedState> {
  if (cachedState) return cachedState;
  if (!loadPromise) {
    loadPromise = (async () => {
      const stored = await readFromIdb();
      if (stored && stored.initialized) {
        cachedState = stored;
        return cachedState;
      }
      const seeded = createInitialSeedState();
      cachedState = seeded;
      await writeToIdb(seeded);
      return seeded;
    })();
  }
  return loadPromise;
}

function saveState(state: PersistedState) {
  state.updatedAt = new Date().toISOString();
  cachedState = state;
  void writeToIdb(state);
}

function activeEntities(state: PersistedState): Entity[] {
  return state.entities.filter((e) => !e.deleted_at);
}

function buildLinksForState(state: PersistedState): EntityLink[] {
  const active = activeEntities(state);
  const byTitle = new Map<string, Entity>();
  for (const e of active) {
    byTitle.set(e.title.toLowerCase(), e);
  }
  const links: EntityLink[] = [];
  for (const src of active) {
    const text = [
      src.body,
      src.meta?.summary || "",
      src.meta?.owner || "",
      src.meta?.context || "",
      src.meta?.decision || "",
      src.meta?.rationale || "",
    ].join("\n");

    const parsed = extractWikiLinks(text);
    const seenTargets = new Set<string>();
    for (const wl of parsed) {
      const target = byTitle.get(wl.title.toLowerCase());
      if (!target || target.id === src.id || seenTargets.has(target.id)) {
        continue;
      }
      seenTargets.add(target.id);
      links.push({
        source_id: src.id,
        target_id: target.id,
        target_title: target.title,
        context_snippet: wl.snippet,
        source_title: src.title,
        source_type: src.type,
        target_type: target.type,
        source_updated_at: src.updated_at,
      });
    }
  }
  return links;
}

function hydrateTask(state: PersistedState, task: TaskItem): TaskItem {
  const src = task.source_entity_id
    ? state.entities.find((e) => e.id === task.source_entity_id && !e.deleted_at)
    : undefined;
  const proj = task.project_id
    ? state.entities.find((e) => e.id === task.project_id && !e.deleted_at)
    : undefined;
  return {
    ...task,
    source_entity_title: src?.title ?? null,
    source_entity_type: src?.type ?? null,
    project_title: proj?.title ?? null,
  };
}

function listTasksFiltered(
  state: PersistedState,
  opts: {
    done?: boolean;
    archived?: boolean;
    includeArchived?: boolean;
    project_id?: string;
    source_entity_id?: string;
    assignee?: string;
  } = {}
): TaskItem[] {
  return state.tasks
    .filter((t) => {
      if (opts.archived) {
        if (!t.archived_at) return false;
      } else if (!opts.includeArchived && t.archived_at) {
        return false;
      }
      if (opts.done !== undefined && t.done !== opts.done) return false;
      if (opts.project_id && t.project_id !== opts.project_id) return false;
      if (opts.source_entity_id && t.source_entity_id !== opts.source_entity_id)
        return false;
      if (
        opts.assignee &&
        t.assignee.toLowerCase() !== opts.assignee.toLowerCase()
      )
        return false;
      return true;
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map((t) => hydrateTask(state, t));
}

function buildJsonBackup(state: PersistedState) {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    entities: activeEntities(state),
    tasks: state.tasks,
  };
}

function buildExportMarkdownFiles(state: PersistedState) {
  const folderByType: Record<EntityType, string> = {
    project: "projects",
    meeting: "meetings",
    decision: "decisions",
    stakeholder: "stakeholders",
    capture: "captures",
    note: "notes",
  };
  const files: Array<{ path: string; content: string }> = [];
  for (const e of activeEntities(state)) {
    const slug =
      e.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || e.id;
    const frontmatter = [
      "---",
      `id: ${e.id}`,
      `type: ${e.type}`,
      `title: ${JSON.stringify(e.title)}`,
      e.status ? `status: ${e.status}` : null,
      e.horizon ? `horizon: ${e.horizon}` : null,
      e.quarter ? `quarter: ${e.quarter}` : null,
      `updated_at: ${e.updated_at}`,
      "---",
      "",
    ]
      .filter((l) => l !== null)
      .join("\n");
    files.push({
      path: `${folderByType[e.type]}/${slug}.md`,
      content: `${frontmatter}\n# ${e.title}\n\n${e.body}\n`,
    });
  }
  return files;
}

export async function downloadStaticExport(kind: "json" | "zip" | "autosave") {
  const state = await ensureState();
  const dateStr = new Date().toISOString().slice(0, 10);

  let blob: Blob;
  let filename: string;

  if (kind === "json" || kind === "autosave") {
    const payload = buildJsonBackup(state);
    blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    filename =
      kind === "autosave"
        ? "waltz-latest-autosave.json"
        : `waltz-backup-${dateStr}.json`;
  } else {
    const zip = new JSZip();
    for (const f of buildExportMarkdownFiles(state)) {
      zip.file(f.path, f.content);
    }
    blob = await zip.generateAsync({ type: "blob" });
    filename = `waltz-second-brain-${dateStr}.zip`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function readJsonBody(init?: RequestInit): Promise<Record<string, unknown>> {
  if (!init?.body) return {};
  if (typeof init.body === "string") {
    return JSON.parse(init.body) as Record<string, unknown>;
  }
  return {};
}

export async function handleStaticApiRequest(
  rawUrl: string,
  init?: RequestInit
): Promise<Response> {
  const state = await ensureState();
  const url = new URL(rawUrl, window.location.origin);
  const basePath = getBasePath();
  let pathname = url.pathname;
  if (basePath && pathname.startsWith(basePath)) {
    pathname = pathname.slice(basePath.length) || "/";
  }
  const method = (init?.method || "GET").toUpperCase();

  // /api/entities
  if (pathname === "/api/entities") {
    if (method === "GET") {
      const type = url.searchParams.get("type") || undefined;
      const status = url.searchParams.get("status") || undefined;
      const tag = url.searchParams.get("tag") || undefined;
      const entities = activeEntities(state)
        .filter((e) => {
          if (type && e.type !== type) return false;
          if (status && e.status !== status) return false;
          if (tag && !(e.tags || []).includes(tag.toLowerCase())) return false;
          return true;
        })
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      return jsonResponse({ entities });
    }
    if (method === "POST") {
      const body = await readJsonBody(init);
      const type = (typeof body.type === "string"
        ? body.type
        : "capture") as EntityType;
      const meta = (
        body.meta && typeof body.meta === "object" ? body.meta : {}
      ) as EntityMeta;
      if (
        (type === "decision" || type === "meeting") &&
        (typeof meta.projectId !== "string" || !meta.projectId.trim())
      ) {
        return jsonResponse(
          {
            error:
              type === "decision"
                ? "A decision must be associated with a project."
                : "A meeting must be associated with a project.",
          },
          400
        );
      }
      const now = new Date().toISOString();
      const entity: Entity = {
        id: uid(type.slice(0, 3)),
        type,
        title: typeof body.title === "string" ? body.title : "Untitled",
        body: typeof body.body === "string" ? body.body : "",
        status:
          typeof body.status === "string"
            ? body.status
            : defaultStatusForType(type),
        horizon: (typeof body.horizon === "string"
          ? body.horizon
          : "") as ProjectHorizon,
        quarter: typeof body.quarter === "string" ? body.quarter : "",
        meta,
        is_sample: 0,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      };
      entity.tags = extractEntityTags(entity);
      state.entities.push(entity);
      syncCheckboxesForEntity(state, entity);
      saveState(state);
      return jsonResponse({ entity }, 201);
    }
  }

  // /api/entities/:id
  const entityMatch = pathname.match(/^\/api\/entities\/([^/]+)$/);
  if (entityMatch) {
    const id = decodeURIComponent(entityMatch[1]);
    const entity = state.entities.find((e) => e.id === id && !e.deleted_at);

    if (method === "GET") {
      if (!entity) return jsonResponse({ error: "Not found" }, 404);
      const links = buildLinksForState(state);
      const backlinks = links.filter((l) => l.target_id === id);
      const outgoingLinks = links.filter((l) => l.source_id === id);

      // Related context
      const active = activeEntities(state);
      const myTags = new Set(entity.tags || []);
      const relatedContext: RelatedContextItem[] = [];
      for (const other of active) {
        if (other.id === id) continue;
        const reasons: string[] = [];
        let score = 0;
        if (
          entity.meta?.projectId &&
          (other.id === entity.meta.projectId ||
            other.meta?.projectId === entity.meta.projectId)
        ) {
          score += 3;
          reasons.push("Same project");
        }
        if (other.meta?.projectId === id) {
          score += 3;
          reasons.push("Linked to project");
        }
        const sharedTags = (other.tags || []).filter((t) => myTags.has(t));
        if (sharedTags.length > 0) {
          score += sharedTags.length;
          reasons.push(`Shared tags: ${sharedTags.map((t) => `#${t}`).join(", ")}`);
        }
        if (score > 0) {
          relatedContext.push({
            id: other.id,
            type: other.type,
            title: other.title,
            status: other.status,
            updated_at: other.updated_at,
            score,
            reasons,
          });
        }
      }
      relatedContext.sort((a, b) => b.score - a.score);

      const tasks = state.tasks
        .filter((t) => {
          if (t.archived_at) return false;
          if (t.source_entity_id === id) return true;
          if (entity.type === "project" && t.project_id === id) return true;
          if (
            entity.type === "stakeholder" &&
            t.assignee.toLowerCase() === entity.title.toLowerCase()
          )
            return true;
          return false;
        })
        .map((t) => hydrateTask(state, t));

      return jsonResponse({
        entity,
        backlinks,
        outgoingLinks,
        relatedContext: relatedContext.slice(0, 12),
        tasks,
      });
    }

    if (method === "PATCH") {
      if (!entity) return jsonResponse({ error: "Not found" }, 404);
      const prevSnapshot = {
        type: entity.type,
        status: entity.status,
        horizon: entity.horizon,
        quarter: entity.quarter,
        meta: { ...entity.meta },
      };
      const body = await readJsonBody(init);
      if (typeof body.type === "string") entity.type = body.type as EntityType;
      if (typeof body.title === "string") entity.title = body.title;
      if (typeof body.body === "string") entity.body = body.body;
      if (typeof body.status === "string") entity.status = body.status;
      if (typeof body.horizon === "string")
        entity.horizon = body.horizon as ProjectHorizon;
      if (typeof body.quarter === "string") entity.quarter = body.quarter;
      if (body.meta && typeof body.meta === "object") {
        entity.meta = mergeMetaPatch(
          entity.meta,
          body.meta as Record<string, unknown>
        );
      }
      const nowIso = new Date().toISOString();
      const trackedUpdates = applyProjectMovementTracking(
        prevSnapshot,
        entity,
        nowIso
      );
      if (trackedUpdates !== undefined) {
        entity.meta = { ...entity.meta, updates: trackedUpdates };
      } else if ("updates" in entity.meta) {
        const copy = { ...entity.meta };
        delete copy.updates;
        entity.meta = copy;
      }
      entity.updated_at = nowIso;
      entity.tags = extractEntityTags(entity);
      syncCheckboxesForEntity(state, entity);
      saveState(state);
      return jsonResponse({ entity });
    }

    if (method === "DELETE") {
      const target = state.entities.find((e) => e.id === id);
      if (!target) return jsonResponse({ error: "Not found" }, 404);
      const permanent = url.searchParams.get("permanent") === "1";
      if (permanent) {
        state.entities = state.entities.filter((e) => e.id !== id);
        state.tasks = state.tasks.filter((t) => t.source_entity_id !== id);
      } else {
        target.deleted_at = new Date().toISOString();
      }
      saveState(state);
      return jsonResponse({ ok: true, permanent });
    }
  }

  // /api/tasks
  if (pathname === "/api/tasks") {
    if (method === "GET") {
      const doneParam = url.searchParams.get("done");
      const done =
        doneParam === "true" ? true : doneParam === "false" ? false : undefined;
      const tasks = listTasksFiltered(state, {
        done,
        archived: url.searchParams.get("archived") === "true",
        includeArchived: url.searchParams.get("includeArchived") === "true",
        project_id: url.searchParams.get("project_id") || undefined,
        source_entity_id: url.searchParams.get("source_entity_id") || undefined,
        assignee: url.searchParams.get("assignee") || undefined,
      });
      return jsonResponse({ tasks });
    }
    if (method === "POST") {
      const body = await readJsonBody(init);
      if (typeof body.title !== "string" || !body.title.trim()) {
        return jsonResponse({ error: "Task title is required" }, 400);
      }
      const now = new Date().toISOString();
      const task: TaskItem = {
        id: uid("tsk"),
        title: body.title.trim(),
        done: false,
        source_entity_id:
          typeof body.source_entity_id === "string" &&
          body.source_entity_id.trim()
            ? body.source_entity_id.trim()
            : null,
        source_line_index: null,
        project_id:
          typeof body.project_id === "string" && body.project_id.trim()
            ? body.project_id.trim()
            : null,
        assignee: typeof body.assignee === "string" ? body.assignee : "",
        due_date: typeof body.due_date === "string" ? body.due_date : "",
        priority:
          body.priority === "high" || body.priority === "low"
            ? body.priority
            : "medium",
        is_sample: 0,
        archived_at: null,
        created_at: now,
        updated_at: now,
      };
      state.tasks.push(task);
      saveState(state);
      return jsonResponse({ task: hydrateTask(state, task) }, 201);
    }
  }

  // /api/tasks/:id
  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const id = decodeURIComponent(taskMatch[1]);
    const task = state.tasks.find((t) => t.id === id);
    if (method === "PATCH") {
      if (!task) return jsonResponse({ error: "Not found" }, 404);
      const body = await readJsonBody(init);
      if (typeof body.title === "string" && body.title.trim())
        task.title = body.title.trim();
      if (body.done !== undefined) task.done = Boolean(body.done);
      if (body.project_id !== undefined) {
        task.project_id =
          typeof body.project_id === "string" && body.project_id.trim()
            ? body.project_id.trim()
            : null;
      }
      if (typeof body.assignee === "string") task.assignee = body.assignee;
      if (typeof body.due_date === "string") task.due_date = body.due_date;
      if (
        body.priority === "low" ||
        body.priority === "medium" ||
        body.priority === "high"
      ) {
        task.priority = body.priority;
      }
      if (body.archived_at !== undefined) {
        task.archived_at =
          typeof body.archived_at === "string" ? body.archived_at : null;
      }
      task.updated_at = new Date().toISOString();
      saveState(state);
      return jsonResponse({ task: hydrateTask(state, task) });
    }
    if (method === "DELETE") {
      if (!task) return jsonResponse({ error: "Not found" }, 404);
      state.tasks = state.tasks.filter((t) => t.id !== id);
      saveState(state);
      return jsonResponse({ ok: true });
    }
  }

  // /api/meta
  if (pathname === "/api/meta") {
    if (method === "GET") {
      const active = activeEntities(state);
      const tagSet = new Set<string>();
      const counts: Record<string, number> = {
        capture: 0,
        project: 0,
        meeting: 0,
        decision: 0,
        stakeholder: 0,
        note: 0,
        openTasks: state.tasks.filter((t) => !t.done && !t.archived_at).length,
      };
      for (const e of active) {
        counts[e.type] = (counts[e.type] || 0) + 1;
        for (const t of e.tags || []) tagSet.add(t);
      }
      const hasSampleData = active.some((e) => e.is_sample === 1);
      return jsonResponse({
        tags: Array.from(tagSet).sort(),
        hasSampleData,
        counts,
      });
    }
    if (method === "DELETE") {
      const sampleIds = new Set(
        state.entities.filter((e) => e.is_sample === 1).map((e) => e.id)
      );
      const beforeEntities = state.entities.length;
      const beforeTasks = state.tasks.length;
      state.entities = state.entities.filter((e) => e.is_sample !== 1);
      state.tasks = state.tasks.filter(
        (t) =>
          t.is_sample !== 1 &&
          (!t.source_entity_id || !sampleIds.has(t.source_entity_id))
      );
      saveState(state);
      return jsonResponse({
        deletedEntities: beforeEntities - state.entities.length,
        deletedTasks: beforeTasks - state.tasks.length,
      });
    }
  }

  // /api/autosave
  if (pathname === "/api/autosave") {
    const payload = buildJsonBackup(state);
    const jsonStr = JSON.stringify(payload);
    const status = {
      exists: true,
      updatedAt: state.updatedAt,
      entityCount: payload.entities.length,
      taskCount: payload.tasks.length,
      byteSize: new TextEncoder().encode(jsonStr).length,
      filename: "IndexedDB (browser)",
    };
    if (method === "POST") {
      saveState(state);
      return jsonResponse({ ok: true, status, payload });
    }
    if (url.searchParams.get("payload") === "1") {
      return jsonResponse({ status, payload });
    }
    return jsonResponse({ status });
  }

  // /api/trash
  if (pathname === "/api/trash") {
    if (method === "GET") {
      const trashed = state.entities
        .filter((e) => Boolean(e.deleted_at))
        .sort((a, b) =>
          (b.deleted_at || "").localeCompare(a.deleted_at || "")
        );
      return jsonResponse({ entities: trashed });
    }
    if (method === "POST") {
      const body = await readJsonBody(init);
      const id = typeof body.id === "string" ? body.id : "";
      const action = body.action === "purge" ? "purge" : "restore";
      const target = state.entities.find((e) => e.id === id && e.deleted_at);
      if (!target) return jsonResponse({ error: "Not found in trash" }, 404);
      if (action === "purge") {
        state.entities = state.entities.filter((e) => e.id !== id);
        state.tasks = state.tasks.filter((t) => t.source_entity_id !== id);
        saveState(state);
        return jsonResponse({ ok: true, action: "purge" });
      }
      target.deleted_at = null;
      saveState(state);
      return jsonResponse({ ok: true, action: "restore", entity: target });
    }
    if (method === "DELETE") {
      const trashedIds = new Set(
        state.entities.filter((e) => Boolean(e.deleted_at)).map((e) => e.id)
      );
      state.entities = state.entities.filter((e) => !e.deleted_at);
      state.tasks = state.tasks.filter(
        (t) => !t.source_entity_id || !trashedIds.has(t.source_entity_id)
      );
      saveState(state);
      return jsonResponse({ ok: true, purged: trashedIds.size });
    }
  }

  // /api/search
  if (pathname === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const rawType = url.searchParams.get("type") || "";
    const tag = url.searchParams.get("tag") || undefined;

    const matchingTasks = (limit: number) =>
      state.tasks
        .filter((t) => !t.archived_at)
        .filter(
          (t) =>
            !q ||
            t.title.toLowerCase().includes(q) ||
            t.assignee.toLowerCase().includes(q)
        )
        .slice(0, limit)
        .map((t) => hydrateTask(state, t));

    if (rawType === "task") {
      return jsonResponse({ results: [], tasks: matchingTasks(25) });
    }

    const results: SearchResult[] = activeEntities(state)
      .filter((e) => {
        if (rawType && e.type !== rawType) return false;
        if (tag && !(e.tags || []).includes(tag.toLowerCase())) return false;
        if (!q) return true;
        const hay = `${e.title}\n${e.body}\n${(e.tags || []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 40)
      .map((e) => ({
        id: e.id,
        type: e.type,
        title: e.title,
        snippet: stripMarkdown(e.body).slice(0, 160),
        status: e.status,
        tags: e.tags || [],
        updated_at: e.updated_at,
      }));

    return jsonResponse({
      results,
      tasks: !rawType && !tag ? matchingTasks(15) : [],
    });
  }

  // /api/graph
  if (pathname === "/api/graph") {
    const typesParam = url.searchParams.get("types");
    const allowedTypes = typesParam
      ? new Set(typesParam.split(",").filter(Boolean))
      : null;
    const tag = url.searchParams.get("tag") || undefined;

    const filtered = activeEntities(state).filter((e) => {
      if (allowedTypes && !allowedTypes.has(e.type)) return false;
      if (tag && !(e.tags || []).includes(tag.toLowerCase())) return false;
      return true;
    });
    const nodeIds = new Set(filtered.map((e) => e.id));
    const links = buildLinksForState(state);

    const edges: GraphEdge[] = [];
    const edgeKeys = new Set<string>();
    const addEdge = (
      source: string,
      target: string,
      kind: GraphEdgeKind,
      snippet: string,
      implicit = false
    ) => {
      if (!nodeIds.has(source) || !nodeIds.has(target) || source === target)
        return;
      const key = `${source}->${target}:${kind}`;
      if (edgeKeys.has(key)) return;
      edgeKeys.add(key);
      edges.push({ source, target, kind, snippet, implicit });
    };

    for (const l of links) {
      addEdge(l.source_id, l.target_id, "mentions", l.context_snippet);
    }
    for (const e of filtered) {
      if (e.meta?.projectId) {
        addEdge(
          e.id,
          e.meta.projectId,
          e.type === "decision" ? "decided" : "relates",
          "Project link",
          true
        );
      }
      if (e.meta?.meetingId) {
        addEdge(e.id, e.meta.meetingId, "informs", "Meeting link", true);
      }
    }

    const degree = new Map<string, number>();
    for (const edge of edges) {
      degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
    }

    const nodes: GraphNode[] = filtered.map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      status: e.status,
      horizon: e.horizon,
      updated_at: e.updated_at,
      tags: e.tags || [],
      degree: degree.get(e.id) || 0,
      openTaskCount: state.tasks.filter(
        (t) =>
          !t.done &&
          !t.archived_at &&
          (t.source_entity_id === e.id || t.project_id === e.id)
      ).length,
    }));

    const graph: GraphData = { nodes, edges };
    return jsonResponse(graph);
  }

  // /api/graph/briefing
  if (pathname === "/api/graph/briefing") {
    const id = url.searchParams.get("id");
    if (!id) return jsonResponse({ error: "Missing id parameter" }, 400);
    const entity = activeEntities(state).find((e) => e.id === id);
    if (!entity) return jsonResponse({ error: "Entity not found" }, 404);

    const active = activeEntities(state);
    const projects = active
      .filter(
        (e) =>
          e.type === "project" &&
          (e.id === entity.meta?.projectId || e.id === entity.id)
      )
      .map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        horizon: p.horizon,
      }));
    const decisions = active
      .filter(
        (e) =>
          e.type === "decision" &&
          (e.meta?.projectId === entity.id ||
            e.body.includes(`[[${entity.title}]]`))
      )
      .map((d) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        updated_at: d.updated_at,
      }));
    const recentMeetings = active
      .filter(
        (e) =>
          e.type === "meeting" &&
          (e.meta?.projectId === entity.id ||
            e.body.includes(`[[${entity.title}]]`))
      )
      .slice(0, 5)
      .map((m) => ({
        id: m.id,
        title: m.title,
        date: m.meta?.date || m.created_at.slice(0, 10),
        updated_at: m.updated_at,
      }));
    const openTasks = state.tasks
      .filter(
        (t) =>
          !t.done &&
          !t.archived_at &&
          (t.source_entity_id === id ||
            t.project_id === id ||
            t.assignee.toLowerCase() === entity.title.toLowerCase())
      )
      .map((t) => {
        const h = hydrateTask(state, t);
        return {
          id: h.id,
          title: h.title,
          priority: h.priority,
          due_date: h.due_date,
          assignee: h.assignee,
          project_title: h.project_title ?? null,
        };
      });

    const briefing: EntityBriefing = {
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
      markdown: `# ${entity.title}\n\n${stripMarkdown(entity.body).slice(0, 400)}`,
    };
    return jsonResponse({ briefing });
  }

  // /api/stakeholders/:id/prep
  const prepMatch = pathname.match(/^\/api\/stakeholders\/([^/]+)\/prep$/);
  if (prepMatch) {
    const id = decodeURIComponent(prepMatch[1]);
    const stakeholder = activeEntities(state).find(
      (e) => e.id === id && e.type === "stakeholder"
    );
    if (!stakeholder)
      return jsonResponse({ error: "Stakeholder not found" }, 404);

    const active = activeEntities(state);
    const assignedTasks = listTasksFiltered(state, {
      done: false,
      assignee: stakeholder.title,
    });
    const pendingDecisions = active.filter(
      (e) =>
        e.type === "decision" &&
        (e.status === "proposed" || e.status === "revisited") &&
        ((e.meta?.stakeholders || []).some(
          (s) => s.toLowerCase() === stakeholder.title.toLowerCase()
        ) ||
          e.body.toLowerCase().includes(stakeholder.title.toLowerCase()))
    );
    const recentMeetings = active
      .filter(
        (e) =>
          e.type === "meeting" &&
          ((e.meta?.attendees || []).some(
            (a) => a.toLowerCase() === stakeholder.title.toLowerCase()
          ) ||
            e.body.toLowerCase().includes(stakeholder.title.toLowerCase()))
      )
      .slice(0, 5)
      .map((meeting) => ({
        meeting,
        blockers: meeting.meta?.blockers || [],
        risks: meeting.meta?.risks || [],
      }));
    const recentMentions = buildLinksForState(state).filter(
      (l) => l.target_id === id
    );

    const brief: StakeholderPrepBrief = {
      stakeholder,
      assignedTasks,
      pendingDecisions,
      recentMeetings,
      recentMentions,
    };
    return jsonResponse({ brief });
  }

  // /api/stakeholders/merge & /api/projects/merge
  if (
    pathname === "/api/stakeholders/merge" ||
    pathname === "/api/projects/merge"
  ) {
    const body = await readJsonBody(init);
    const sourceId = typeof body.sourceId === "string" ? body.sourceId : "";
    const targetId = typeof body.targetId === "string" ? body.targetId : "";
    const source = activeEntities(state).find((e) => e.id === sourceId);
    const target = activeEntities(state).find((e) => e.id === targetId);
    if (!source || !target || sourceId === targetId) {
      return jsonResponse({ error: "Invalid source or target entity" }, 400);
    }

    let updatedTasks = 0;
    for (const t of state.tasks) {
      if (pathname.endsWith("/projects/merge")) {
        if (t.project_id === source.id) {
          t.project_id = target.id;
          updatedTasks++;
        }
      } else if (t.assignee.toLowerCase() === source.title.toLowerCase()) {
        t.assignee = target.title;
        updatedTasks++;
      }
    }

    let updatedEntities = 0;
    for (const e of activeEntities(state)) {
      if (e.id === source.id) continue;
      if (e.body.includes(`[[${source.title}]]`)) {
        e.body = e.body.replaceAll(`[[${source.title}]]`, `[[${target.title}]]`);
        updatedEntities++;
      }
      if (pathname.endsWith("/projects/merge") && e.meta?.projectId === source.id) {
        e.meta.projectId = target.id;
        updatedEntities++;
      }
    }

    source.deleted_at = new Date().toISOString();
    saveState(state);
    return jsonResponse({
      result: {
        mergedIntoId: target.id,
        updatedTasks,
        updatedEntities,
      },
    });
  }

  // /api/meetings/import
  if (pathname === "/api/meetings/import" && method === "POST") {
    const body = await readJsonBody(init);
    const mode = body.mode === "commit" ? "commit" : "preview";
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim()) {
      return jsonResponse({ error: "Meeting report text is required" }, 400);
    }
    if (mode === "preview") {
      const parsed = parseMeetingReport(text);
      return jsonResponse({
        preview: {
          ...parsed,
          existingProjects: activeEntities(state)
            .filter((e) => e.type === "project")
            .map((p) => ({ id: p.id, title: p.title })),
          existingStakeholders: activeEntities(state)
            .filter((e) => e.type === "stakeholder")
            .map((s) => ({ id: s.id, title: s.title })),
          existingMeetings: activeEntities(state)
            .filter((e) => e.type === "meeting")
            .map((m) => ({
              id: m.id,
              title: m.title,
              date: m.meta?.date || "",
              projectId: m.meta?.projectId || "",
            })),
        },
      });
    }

    const parsed = parseMeetingReport(text);
    const now = new Date().toISOString();
    let projectId =
      typeof body.projectId === "string" ? body.projectId.trim() : "";
    if (!projectId && typeof body.newProjectTitle === "string" && body.newProjectTitle.trim()) {
      const proj: Entity = {
        id: uid("proj"),
        type: "project",
        title: body.newProjectTitle.trim(),
        body: "",
        status: "planned",
        horizon: "",
        quarter: "",
        meta: {},
        is_sample: 0,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      };
      state.entities.push(proj);
      projectId = proj.id;
    }

    const meeting: Entity = {
      id: uid("mtg"),
      type: "meeting",
      title:
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim()
          : parsed.title || "Imported Meeting",
      body: text,
      status: "",
      horizon: "",
      quarter: "",
      meta: {
        date:
          typeof body.date === "string" && body.date.trim()
            ? body.date.trim()
            : parsed.date || now.slice(0, 10),
        duration: parsed.duration || "",
        projectId: projectId || undefined,
        attendees: parsed.participants || [],
        summary: (parsed.executiveSummary || []).join("\n"),
        keyOutcomes: parsed.keyOutcomes || [],
        blockers: parsed.primaryBlocker || [],
        risks: parsed.risks || [],
        dependencies: parsed.dependencies || [],
      },
      is_sample: 0,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    meeting.tags = extractEntityTags(meeting);
    state.entities.push(meeting);

    const createdDecisionIds: string[] = [];
    const decisionsInput = Array.isArray(body.decisions)
      ? body.decisions
      : parsed.decisions || [];
    for (const d of decisionsInput as Array<{
      title?: string;
      status?: DecisionStatus;
      decision?: string;
      rationale?: string;
      context?: string;
      include?: boolean;
    }>) {
      if (d.include === false || !d.title) continue;
      const dec: Entity = {
        id: uid("dec"),
        type: "decision",
        title: d.title,
        body: d.decision || "",
        status: d.status || "proposed",
        horizon: "",
        quarter: "",
        meta: {
          projectId: projectId || undefined,
          meetingId: meeting.id,
          date: meeting.meta.date,
          context: d.context || "",
          decision: d.decision || "",
          rationale: d.rationale || "",
        },
        is_sample: 0,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      };
      dec.tags = extractEntityTags(dec);
      state.entities.push(dec);
      createdDecisionIds.push(dec.id);
    }

    const createdTaskIds: string[] = [];
    const actionsInput = Array.isArray(body.actionItems)
      ? body.actionItems
      : parsed.actionItems || [];
    for (const a of actionsInput as Array<{
      title?: string;
      assignee?: string;
      dueDate?: string;
      priority?: "low" | "medium" | "high";
      include?: boolean;
    }>) {
      if (a.include === false || !a.title) continue;
      const t: TaskItem = {
        id: uid("tsk"),
        title: a.title,
        done: false,
        source_entity_id: meeting.id,
        source_line_index: null,
        project_id: projectId || null,
        assignee: a.assignee || "",
        due_date: a.dueDate || "",
        priority: a.priority || "medium",
        is_sample: 0,
        archived_at: null,
        created_at: now,
        updated_at: now,
      };
      state.tasks.push(t);
      createdTaskIds.push(t.id);
    }

    saveState(state);
    return jsonResponse(
      {
        result: {
          meetingId: meeting.id,
          projectId,
          createdDecisionIds,
          createdTaskIds,
        },
      },
      201
    );
  }

  // /api/import/json/preview
  if (pathname === "/api/import/json/preview" && method === "POST") {
    const body = await readJsonBody(init);
    const raw =
      body && body.data && typeof body.data === "object" ? body.data : body;
    const payload = normalizeFlexibleJsonPayload(raw);

    const byId = new Map(state.entities.map((e) => [e.id, e]));
    const byTitle = new Map(
      activeEntities(state).map((e) => [
        `${e.type}:${e.title.toLowerCase()}`,
        e,
      ])
    );

    let newEntities = 0;
    let updateIdEntities = 0;
    let duplicateTitleEntities = 0;
    const entitiesPreview: ImportPreviewEntity[] = payload.entities.map((inc) => {
      const idMatch = byId.get(inc.id);
      if (idMatch) {
        updateIdEntities++;
        return {
          incomingId: inc.id,
          type: inc.type,
          title: inc.title,
          matchStatus: "update_id",
          matchedEntityId: idMatch.id,
          matchedEntityTitle: idMatch.title,
          defaultResolution: "merge",
        };
      }
      const titleMatch = byTitle.get(`${inc.type}:${inc.title.toLowerCase()}`);
      if (titleMatch) {
        duplicateTitleEntities++;
        return {
          incomingId: inc.id,
          type: inc.type,
          title: inc.title,
          matchStatus: "duplicate_title",
          matchedEntityId: titleMatch.id,
          matchedEntityTitle: titleMatch.title,
          defaultResolution: "merge",
        };
      }
      newEntities++;
      return {
        incomingId: inc.id,
        type: inc.type,
        title: inc.title,
        matchStatus: "new",
        defaultResolution: "merge",
      };
    });

    const incomingTasks = payload.tasks ?? [];
    const taskById = new Set(state.tasks.map((t) => t.id));
    let newTasks = 0;
    let updateTasks = 0;
    const tasksPreview: ImportPreviewTask[] = incomingTasks.map((t) => {
      const exists = taskById.has(t.id);
      if (exists) updateTasks++;
      else newTasks++;
      return {
        incomingId: t.id,
        title: t.title,
        matchStatus: exists ? "update_id" : "new",
      };
    });

    const preview: ImportPreviewResult = {
      entities: entitiesPreview,
      tasks: tasksPreview,
      counts: {
        newEntities,
        updateIdEntities,
        duplicateTitleEntities,
        newTasks,
        updateTasks,
      },
    };
    return jsonResponse({ ok: true, preview });
  }

  // /api/import/json
  if (pathname === "/api/import/json" && method === "POST") {
    const body = await readJsonBody(init);
    const mode = body.mode === "replace" ? "replace" : "merge";
    const raw =
      body && body.data && typeof body.data === "object" ? body.data : body;
    const payload = normalizeFlexibleJsonPayload(raw);
    const resolutions = (body.resolutions || {}) as Record<
      string,
      ImportEntityResolution
    >;

    const incomingTasks = payload.tasks ?? [];
    if (mode === "replace") {
      state.entities = payload.entities.map((e) => ({
        ...e,
        tags: extractEntityTags(e),
      }));
      state.tasks = [...incomingTasks];
    } else {
      for (const inc of payload.entities) {
        const res = resolutions[inc.id];
        if (res === "skip") continue;
        const idx = state.entities.findIndex((e) => e.id === inc.id);
        if (idx >= 0 && res !== "copy") {
          state.entities[idx] = { ...inc, tags: extractEntityTags(inc) };
        } else {
          const copyId = idx >= 0 ? uid(inc.type.slice(0, 3)) : inc.id;
          state.entities.push({
            ...inc,
            id: copyId,
            tags: extractEntityTags(inc),
          });
        }
      }
      for (const t of incomingTasks) {
        const idx = state.tasks.findIndex((x) => x.id === t.id);
        if (idx >= 0) state.tasks[idx] = { ...t };
        else state.tasks.push({ ...t });
      }
    }
    saveState(state);
    return jsonResponse({
      ok: true,
      importedEntities: payload.entities.length,
      importedTasks: incomingTasks.length,
    });
  }

  return jsonResponse({ error: `Unhandled static API route: ${pathname}` }, 404);
}

export function installStaticFetch() {
  if (fetchInstalled || typeof window === "undefined" || !isStaticMode()) {
    return;
  }
  fetchInstalled = true;
  const originalFetch = window.fetch.bind(window);
  const basePath = getBasePath();

  window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const isApiCall =
      rawUrl.startsWith("/api/") ||
      (basePath && rawUrl.startsWith(`${basePath}/api/`)) ||
      rawUrl.includes("://") && new URL(rawUrl).pathname.startsWith("/api/");

    if (isApiCall) {
      return handleStaticApiRequest(rawUrl, init);
    }
    return originalFetch(input, init);
  };
}
