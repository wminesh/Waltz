import type { EntityType } from "./types";

export const ACTIVITY_STORAGE_KEY = "waltz_activity_log";
export const ACTIVITY_SESSION_KEY = "waltz_activity_session";
export const MAX_ACTIVITY_ENTRIES = 200;

export type ActivityElementType =
  | EntityType
  | "task"
  | "import"
  | "merge"
  | "entity";

export type ActivityAction =
  | "created"
  | "updated"
  | "completed"
  | "reopened"
  | "deleted"
  | "restored"
  | "purged"
  | "imported"
  | "merged";

export interface ActivityChangeDetail {
  field: string;
  summary: string;
}

export interface ActivityEntry {
  id: string;
  sessionId: string;
  sessionStartedAt: string;
  timestamp: string;
  elementType: ActivityElementType;
  action: ActivityAction;
  targetId?: string;
  targetTitle: string;
  href?: string;
  details: ActivityChangeDetail[];
}

interface SessionMeta {
  sessionId: string;
  sessionStartedAt: string;
}

const listeners = new Set<() => void>();
const entityCache = new Map<
  string,
  { title: string; type: ActivityElementType }
>();

let cachedRaw: string | null | undefined = undefined;
let cachedEntries: ActivityEntry[] = [];

function emitChange() {
  cachedRaw = undefined;
  for (const listener of listeners) listener();
}

export function subscribeActivityLog(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACTIVITY_STORAGE_KEY) emitChange();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function getOrCreateSessionMeta(): SessionMeta {
  if (typeof window === "undefined") {
    return {
      sessionId: "server",
      sessionStartedAt: new Date().toISOString(),
    };
  }
  try {
    const raw = window.sessionStorage.getItem(ACTIVITY_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionMeta>;
      if (parsed.sessionId && parsed.sessionStartedAt) {
        return {
          sessionId: parsed.sessionId,
          sessionStartedAt: parsed.sessionStartedAt,
        };
      }
    }
  } catch {
    // ignore
  }
  const meta: SessionMeta = {
    sessionId:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sessionStartedAt: new Date().toISOString(),
  };
  try {
    window.sessionStorage.setItem(ACTIVITY_SESSION_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
  return meta;
}

export function readActivityEntries(): ActivityEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (raw === cachedRaw) return cachedEntries;
    cachedRaw = raw;
    if (!raw) {
      cachedEntries = [];
      return cachedEntries;
    }
    const parsed = JSON.parse(raw);
    cachedEntries = Array.isArray(parsed) ? (parsed as ActivityEntry[]) : [];
    return cachedEntries;
  } catch {
    cachedEntries = [];
    return cachedEntries;
  }
}

export function appendActivityEntry(
  entry: Omit<ActivityEntry, "id" | "sessionId" | "sessionStartedAt" | "timestamp"> &
    Partial<Pick<ActivityEntry, "id" | "sessionId" | "sessionStartedAt" | "timestamp">>
): ActivityEntry {
  const session = getOrCreateSessionMeta();
  const fullEntry: ActivityEntry = {
    id:
      entry.id ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    sessionId: entry.sessionId || session.sessionId,
    sessionStartedAt: entry.sessionStartedAt || session.sessionStartedAt,
    timestamp: entry.timestamp || new Date().toISOString(),
    elementType: entry.elementType,
    action: entry.action,
    targetId: entry.targetId,
    targetTitle: entry.targetTitle,
    href: entry.href,
    details: entry.details,
  };

  if (typeof window !== "undefined") {
    const current = readActivityEntries();
    const next = [fullEntry, ...current].slice(0, MAX_ACTIVITY_ENTRIES);
    try {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
    emitChange();
  }
  return fullEntry;
}

export function clearActivityLog(scope: "all" | "session" = "all") {
  if (typeof window === "undefined") return;
  try {
    if (scope === "all") {
      window.localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } else {
      const { sessionId } = getOrCreateSessionMeta();
      const remaining = readActivityEntries().filter(
        (e) => e.sessionId !== sessionId
      );
      window.localStorage.setItem(
        ACTIVITY_STORAGE_KEY,
        JSON.stringify(remaining)
      );
    }
  } catch {
    // ignore
  }
  emitChange();
}

export function extractEntityPatchDetails(
  reqBody: Record<string, unknown>
): ActivityChangeDetail[] {
  const details: ActivityChangeDetail[] = [];
  if (typeof reqBody.title === "string") {
    details.push({ field: "title", summary: `Title: "${reqBody.title}"` });
  }
  if (typeof reqBody.type === "string") {
    details.push({ field: "type", summary: `Type → ${reqBody.type}` });
  }
  if (typeof reqBody.status === "string") {
    details.push({
      field: "status",
      summary: `Status → ${reqBody.status || "none"}`,
    });
  }
  if (typeof reqBody.horizon === "string") {
    details.push({
      field: "horizon",
      summary: `Horizon → ${reqBody.horizon || "none"}`,
    });
  }
  if (typeof reqBody.quarter === "string") {
    details.push({
      field: "quarter",
      summary: `Quarter → ${reqBody.quarter || "unscheduled"}`,
    });
  }
  if (typeof reqBody.body === "string") {
    details.push({ field: "body", summary: "Updated notes/body" });
  }
  if (reqBody.meta && typeof reqBody.meta === "object") {
    const meta = reqBody.meta as Record<string, unknown>;
    if ("projectId" in meta) {
      const pid = typeof meta.projectId === "string" ? meta.projectId : "";
      const projName = pid ? entityCache.get(pid)?.title || pid : "none";
      details.push({ field: "project", summary: `Project → ${projName}` });
    }
    if ("parentProjectId" in meta) {
      const pid =
        typeof meta.parentProjectId === "string" ? meta.parentProjectId : "";
      const parentName = pid ? entityCache.get(pid)?.title || pid : "none";
      details.push({
        field: "parentProject",
        summary: `Parent → ${parentName}`,
      });
    }
    if (typeof meta.date === "string") {
      details.push({ field: "date", summary: `Date → ${meta.date}` });
    }
    if (typeof meta.summary === "string") {
      details.push({ field: "summary", summary: "Updated summary" });
    }
    if (Array.isArray(meta.attendees)) {
      details.push({
        field: "attendees",
        summary: `Attendees (${meta.attendees.length})`,
      });
    }
    if (typeof meta.email === "string" || meta.email === null) {
      details.push({
        field: "email",
        summary: meta.email ? `Email → ${String(meta.email)}` : "Cleared email",
      });
    }
    if (typeof meta.role === "string") {
      details.push({ field: "role", summary: `Role → ${meta.role}` });
    }
    if (typeof meta.team === "string") {
      details.push({ field: "team", summary: `Team → ${meta.team}` });
    }
  }
  return details;
}

export function extractTaskPatchDetails(
  reqBody: Record<string, unknown>
): ActivityChangeDetail[] {
  const details: ActivityChangeDetail[] = [];
  if (typeof reqBody.done === "boolean") {
    details.push({
      field: "done",
      summary: reqBody.done ? "Marked completed" : "Reopened task",
    });
  }
  if (typeof reqBody.title === "string") {
    details.push({ field: "title", summary: `Title: "${reqBody.title}"` });
  }
  if (typeof reqBody.assignee === "string") {
    details.push({
      field: "assignee",
      summary: `Assignee → ${reqBody.assignee || "Unassigned"}`,
    });
  }
  if (typeof reqBody.due_date === "string") {
    details.push({
      field: "due_date",
      summary: `Due → ${reqBody.due_date || "Cleared"}`,
    });
  }
  if (typeof reqBody.priority === "string") {
    details.push({
      field: "priority",
      summary: `Priority → ${reqBody.priority}`,
    });
  }
  if ("project_id" in reqBody) {
    const pid =
      typeof reqBody.project_id === "string" ? reqBody.project_id : "";
    const projName = pid ? entityCache.get(pid)?.title || pid : "No Project";
    details.push({ field: "project", summary: `Project → ${projName}` });
  }
  if ("archived_at" in reqBody) {
    details.push({
      field: "archived",
      summary: reqBody.archived_at ? "Archived task" : "Unarchived task",
    });
  }
  return details;
}

function cacheEntityList(data: unknown) {
  if (!data || typeof data !== "object") return;
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.entities)) {
    for (const e of obj.entities) {
      if (e && typeof e === "object") {
        const ent = e as Record<string, unknown>;
        if (
          typeof ent.id === "string" &&
          typeof ent.title === "string" &&
          typeof ent.type === "string"
        ) {
          entityCache.set(ent.id, {
            title: ent.title,
            type: ent.type as ActivityElementType,
          });
        }
      }
    }
  }
  if (obj.entity && typeof obj.entity === "object") {
    const ent = obj.entity as Record<string, unknown>;
    if (
      typeof ent.id === "string" &&
      typeof ent.title === "string" &&
      typeof ent.type === "string"
    ) {
      entityCache.set(ent.id, {
        title: ent.title,
        type: ent.type as ActivityElementType,
      });
    }
  }
  if (Array.isArray(obj.tasks)) {
    for (const t of obj.tasks) {
      if (t && typeof t === "object") {
        const task = t as Record<string, unknown>;
        if (typeof task.id === "string" && typeof task.title === "string") {
          entityCache.set(task.id, { title: task.title, type: "task" });
        }
      }
    }
  }
  if (obj.task && typeof obj.task === "object") {
    const task = obj.task as Record<string, unknown>;
    if (typeof task.id === "string" && typeof task.title === "string") {
      entityCache.set(task.id, { title: task.title, type: "task" });
    }
  }
}

function parseJsonBody(init?: RequestInit): Record<string, unknown> | null {
  if (!init?.body || typeof init.body !== "string") return null;
  try {
    const parsed = JSON.parse(init.body);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function installActivityFetch() {
  if (typeof window === "undefined") return;
  const g = globalThis as unknown as { __waltzActivityFetchInstalled?: boolean };
  if (g.__waltzActivityFetchInstalled) return;
  g.__waltzActivityFetchInstalled = true;

  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await origFetch(input, init);
    try {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const url = new URL(urlStr, window.location.origin);
      if (url.origin !== window.location.origin) return res;
      if (!url.pathname.startsWith("/api/")) return res;

      const method = (init?.method || "GET").toUpperCase();
      if (!res.ok) return res;

      const resJson = await res
        .clone()
        .json()
        .catch(() => null);
      cacheEntityList(resJson);

      if (method === "GET") return res;

      const reqBody = parseJsonBody(init) || {};
      const path = url.pathname;

      if (path === "/api/entities" && method === "POST") {
        const ent = (resJson as { entity?: Record<string, unknown> })?.entity;
        if (ent && typeof ent.id === "string") {
          const type = (ent.type as ActivityElementType) || "entity";
          const details: ActivityChangeDetail[] = [];
          if (typeof ent.status === "string" && ent.status) {
            details.push({ field: "status", summary: `Status: ${ent.status}` });
          }
          if (typeof ent.horizon === "string" && ent.horizon) {
            details.push({
              field: "horizon",
              summary: `Horizon: ${ent.horizon}`,
            });
          }
          if (typeof ent.quarter === "string" && ent.quarter) {
            details.push({
              field: "quarter",
              summary: `Quarter: ${ent.quarter}`,
            });
          }
          appendActivityEntry({
            elementType: type,
            action: "created",
            targetId: ent.id,
            targetTitle: String(ent.title || "Untitled"),
            href: `/entity/${ent.id}`,
            details,
          });
        }
      } else if (path.startsWith("/api/entities/") && method === "PATCH") {
        const id = path.slice("/api/entities/".length);
        const ent = (resJson as { entity?: Record<string, unknown> })?.entity;
        if (ent) {
          appendActivityEntry({
            elementType: (ent.type as ActivityElementType) || "entity",
            action: "updated",
            targetId: id,
            targetTitle: String(ent.title || entityCache.get(id)?.title || id),
            href: `/entity/${id}`,
            details: extractEntityPatchDetails(reqBody),
          });
        }
      } else if (path.startsWith("/api/entities/") && method === "DELETE") {
        const id = path.slice("/api/entities/".length);
        const cached = entityCache.get(id);
        const permanent = url.searchParams.get("permanent") === "1";
        appendActivityEntry({
          elementType: cached?.type || "entity",
          action: permanent ? "purged" : "deleted",
          targetId: id,
          targetTitle: cached?.title || id,
          details: [
            {
              field: "trash",
              summary: permanent ? "Permanently deleted" : "Moved to Trash",
            },
          ],
        });
      } else if (path === "/api/tasks" && method === "POST") {
        const task = (resJson as { task?: Record<string, unknown> })?.task;
        if (task && typeof task.id === "string") {
          const details: ActivityChangeDetail[] = [];
          if (typeof task.assignee === "string" && task.assignee) {
            details.push({
              field: "assignee",
              summary: `Assignee: ${task.assignee}`,
            });
          }
          if (typeof task.due_date === "string" && task.due_date) {
            details.push({
              field: "due_date",
              summary: `Due: ${task.due_date}`,
            });
          }
          if (typeof task.priority === "string" && task.priority !== "medium") {
            details.push({
              field: "priority",
              summary: `Priority: ${task.priority}`,
            });
          }
          appendActivityEntry({
            elementType: "task",
            action: "created",
            targetId: task.id,
            targetTitle: String(task.title || "Untitled task"),
            href: "/tasks",
            details,
          });
        }
      } else if (path.startsWith("/api/tasks/") && method === "PATCH") {
        const id = path.slice("/api/tasks/".length);
        const task = (resJson as { task?: Record<string, unknown> })?.task;
        const action: ActivityAction =
          reqBody.done === true
            ? "completed"
            : reqBody.done === false
              ? "reopened"
              : "updated";
        appendActivityEntry({
          elementType: "task",
          action,
          targetId: id,
          targetTitle: String(
            task?.title || entityCache.get(id)?.title || "Task"
          ),
          href: "/tasks",
          details: extractTaskPatchDetails(reqBody),
        });
      } else if (path.startsWith("/api/tasks/") && method === "DELETE") {
        const id = path.slice("/api/tasks/".length);
        const cached = entityCache.get(id);
        appendActivityEntry({
          elementType: "task",
          action: "deleted",
          targetId: id,
          targetTitle: cached?.title || "Task",
          href: "/tasks",
          details: [{ field: "deleted", summary: "Deleted task" }],
        });
      } else if (
        path === "/api/meetings/import" &&
        method === "POST" &&
        reqBody.mode === "commit"
      ) {
        const result = (resJson as { result?: Record<string, unknown> })
          ?.result;
        if (result && typeof result.meetingId === "string") {
          const details: ActivityChangeDetail[] = [];
          if (typeof result.tasksSynced === "number" && result.tasksSynced > 0) {
            details.push({
              field: "tasks",
              summary: `${result.tasksSynced} tasks synced`,
            });
          }
          if (
            typeof result.decisionsCreated === "number" &&
            result.decisionsCreated > 0
          ) {
            details.push({
              field: "decisions",
              summary: `${result.decisionsCreated} decisions created`,
            });
          }
          if (
            typeof result.createdStakeholders === "number" &&
            result.createdStakeholders > 0
          ) {
            details.push({
              field: "stakeholders",
              summary: `${result.createdStakeholders} stakeholders added`,
            });
          }
          appendActivityEntry({
            elementType: "meeting",
            action: "imported",
            targetId: result.meetingId,
            targetTitle: String(reqBody.title || "Imported Meeting"),
            href: `/entity/${result.meetingId}`,
            details,
          });
        }
      } else if (path === "/api/import/json" && method === "POST") {
        appendActivityEntry({
          elementType: "import",
          action: "imported",
          targetTitle: "JSON Workspace Import",
          details: [{ field: "import", summary: "Imported entities/tasks" }],
        });
      } else if (
        (path === "/api/projects/merge" ||
          path === "/api/stakeholders/merge") &&
        method === "POST"
      ) {
        const isProj = path === "/api/projects/merge";
        const msg = (resJson as { message?: string })?.message;
        appendActivityEntry({
          elementType: isProj ? "project" : "stakeholder",
          action: "merged",
          targetTitle: msg || (isProj ? "Merged Projects" : "Merged Stakeholders"),
          details: [{ field: "merge", summary: "Consolidated duplicates" }],
        });
      } else if (path === "/api/trash" && method === "POST") {
        const id = typeof reqBody.id === "string" ? reqBody.id : undefined;
        const cached = id ? entityCache.get(id) : undefined;
        const isRestore = reqBody.action === "restore";
        appendActivityEntry({
          elementType: cached?.type || "entity",
          action: isRestore ? "restored" : "purged",
          targetId: id,
          targetTitle: cached?.title || id || "Trash item",
          href: isRestore && id ? `/entity/${id}` : undefined,
          details: [
            {
              field: "trash",
              summary: isRestore ? "Restored from Trash" : "Purged permanently",
            },
          ],
        });
      }
    } catch {
      // Never break fetch on activity logging errors
    }
    return res;
  };
}
