"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/components/ThemeProvider";
import {
  AttentionNudgesStrip,
  type AttentionNudge,
} from "@/components/home/AttentionNudgesStrip";
import { ProjectSummaryCard } from "@/components/home/ProjectSummaryCard";
import { UnlinkedInboxCard } from "@/components/home/UnlinkedInboxCard";
import { entityHref } from "@/lib/static-mode";
import {
  CURRENT_USER_NAME,
  isEntityRelatedToUser,
  isTaskOnMyPlate,
} from "@/lib/user";
import type { Entity, TaskItem } from "@/lib/types";
import { Home as HomeIcon, Search, X } from "lucide-react";

const SNOOZE_KEY = "waltz_snoozed_nudges";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

type ProjectStatusFilter =
  | "active"
  | "all"
  | "in_progress"
  | "planned"
  | "blocked"
  | "idea"
  | "shipped";

const STATUS_FILTERS: Array<{ value: ProjectStatusFilter; label: string }> = [
  { value: "active", label: "Active" },
  { value: "all", label: "All" },
  { value: "in_progress", label: "In Progress" },
  { value: "planned", label: "Planned" },
  { value: "blocked", label: "Blocked" },
  { value: "idea", label: "Idea" },
  { value: "shipped", label: "Shipped" },
];

function readSnoozedNudges(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function getSnoozeExpiryMs(): number {
  return Date.now() + SEVEN_DAYS_MS;
}

export default function HomePage() {
  const { refreshTick, triggerRefresh } = useWorkspace();

  const [allEntities, setAllEntities] = useState<Entity[]>([]);
  const [openTasks, setOpenTasks] = useState<TaskItem[]>([]);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [statusFilter, setStatusFilter] =
    useState<ProjectStatusFilter>("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [snoozedNudges, setSnoozedNudges] = useState<Record<string, number>>(
    {}
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
      setSnoozedNudges(readSnoozedNudges());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities", { signal: controller.signal }),
      fetch("/api/tasks?done=false", { signal: controller.signal }),
    ])
      .then(async ([allRes, taskRes]) => {
        if (controller.signal.aborted) return;
        if (allRes.ok) {
          const d = await allRes.json();
          setAllEntities(d.entities || []);
        }
        if (taskRes.ok) {
          const d = await taskRes.json();
          setOpenTasks(d.tasks || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const captures = useMemo(
    () => allEntities.filter((e) => e.type === "capture"),
    [allEntities]
  );

  const projects = useMemo(
    () => allEntities.filter((e) => e.type === "project"),
    [allEntities]
  );

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  /** Map every project/slice ID to its top-level ancestor project ID (cycle-safe). */
  const rootIdByProjectId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      let cur: Entity | undefined = p;
      const seen = new Set<string>([p.id]);
      while (cur?.meta.parentProjectId && projectById.has(cur.meta.parentProjectId)) {
        const parentId = cur.meta.parentProjectId;
        if (seen.has(parentId)) break;
        seen.add(parentId);
        cur = projectById.get(parentId);
      }
      map.set(p.id, cur ? cur.id : p.id);
    }
    return map;
  }, [projects, projectById]);

  const { myEntityIds, myProjectIds } = useMemo(() => {
    const eIds = new Set<string>();
    const pIds = new Set<string>();
    for (const e of allEntities) {
      if (isEntityRelatedToUser(e)) {
        eIds.add(e.id);
        if (e.type === "project") pIds.add(e.id);
        if (e.meta.projectId) pIds.add(e.meta.projectId);
      }
    }
    for (const t of openTasks) {
      if (isTaskOnMyPlate(t)) {
        if (t.project_id) pIds.add(t.project_id);
        if (t.source_entity_id) eIds.add(t.source_entity_id);
      }
    }
    return { myEntityIds: eIds, myProjectIds: pIds };
  }, [allEntities, openTasks]);

  const todayIso = useMemo(
    () => (nowMs !== null ? new Date(nowMs).toISOString().slice(0, 10) : ""),
    [nowMs]
  );

  const scopedOpenTasks = useMemo(() => {
    const prioRank: Record<string, number> = { high: 0, medium: 1, low: 2 };
    const filtered = openTasks.filter(
      (t) => scope === "all" || isTaskOnMyPlate(t, myEntityIds)
    );
    return [...filtered].sort((a, b) => {
      if (a.due_date && b.due_date && a.due_date !== b.due_date) {
        return a.due_date.localeCompare(b.due_date);
      }
      if (a.due_date && !b.due_date) return -1;
      if (!a.due_date && b.due_date) return 1;
      return (prioRank[a.priority] ?? 1) - (prioRank[b.priority] ?? 1);
    });
  }, [openTasks, scope, myEntityIds]);

  const meetingBlockersByRoot = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allEntities) {
      if (e.type !== "meeting" || !e.meta.blockers?.length) continue;
      if (scope === "mine" && !isEntityRelatedToUser(e, myProjectIds)) continue;
      const rootId = e.meta.projectId
        ? rootIdByProjectId.get(e.meta.projectId)
        : undefined;
      if (!rootId) continue;
      const count = e.meta.blockers.filter((b) => b.trim()).length;
      if (count > 0) {
        map.set(rootId, (map.get(rootId) || 0) + count);
      }
    }
    return map;
  }, [allEntities, scope, myProjectIds, rootIdByProjectId]);

  const pendingDecisionsByRoot = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allEntities) {
      if (e.type !== "decision") continue;
      if (
        e.status !== "proposed" &&
        e.status !== "revisited" &&
        Boolean(e.status)
      ) {
        continue;
      }
      if (scope === "mine" && !isEntityRelatedToUser(e, myProjectIds)) continue;
      const rootId = e.meta.projectId
        ? rootIdByProjectId.get(e.meta.projectId)
        : undefined;
      if (rootId) {
        map.set(rootId, (map.get(rootId) || 0) + 1);
      }
    }
    return map;
  }, [allEntities, scope, myProjectIds, rootIdByProjectId]);

  const topLevelProjects = useMemo(() => {
    return projects
      .filter(
        (p) => !p.meta.parentProjectId || !projectById.has(p.meta.parentProjectId)
      )
      .sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
      );
  }, [projects, projectById]);

  const slicesByRoot = useMemo(() => {
    const map = new Map<string, Entity[]>();
    for (const p of projects) {
      const rootId = rootIdByProjectId.get(p.id);
      if (!rootId || rootId === p.id) continue;
      const arr = map.get(rootId) || [];
      arr.push(p);
      map.set(rootId, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
      );
    }
    return map;
  }, [projects, rootIdByProjectId]);

  const tasksByRoot = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of scopedOpenTasks) {
      if (!t.project_id) continue;
      const rootId = rootIdByProjectId.get(t.project_id);
      if (!rootId) continue;
      const arr = map.get(rootId) || [];
      arr.push(t);
      map.set(rootId, arr);
    }
    return map;
  }, [scopedOpenTasks, rootIdByProjectId]);

  const visibleProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return topLevelProjects.filter((p) => {
      if (statusFilter === "active") {
        if (
          p.status !== "in_progress" &&
          p.status !== "planned" &&
          p.status !== "blocked"
        ) {
          return false;
        }
      } else if (statusFilter !== "all" && p.status !== statusFilter) {
        return false;
      }

      if (scope === "mine") {
        const slices = slicesByRoot.get(p.id) || [];
        const hasMyTasks = (tasksByRoot.get(p.id)?.length || 0) > 0;
        const sliceRelated = slices.some((s) =>
          isEntityRelatedToUser(s, myProjectIds)
        );
        if (
          !isEntityRelatedToUser(p, myProjectIds) &&
          !hasMyTasks &&
          !sliceRelated
        ) {
          return false;
        }
      }

      if (!q) return true;
      const slices = slicesByRoot.get(p.id) || [];
      const hay = [
        p.title,
        p.meta.summary,
        p.meta.owner,
        p.quarter,
        ...slices.map((s) => s.title),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    topLevelProjects,
    statusFilter,
    scope,
    searchQuery,
    slicesByRoot,
    tasksByRoot,
    myProjectIds,
  ]);

  const unlinkedOpenTasks = useMemo(
    () =>
      scopedOpenTasks.filter(
        (t) => !t.project_id || !projectById.has(t.project_id)
      ),
    [scopedOpenTasks, projectById]
  );

  const unprocessedCaptures = useMemo(
    () => captures.filter((c) => c.status === "unprocessed"),
    [captures]
  );

  const attentionNudges = useMemo<AttentionNudge[]>(() => {
    if (nowMs === null) return [];
    const dayMs = 24 * 60 * 60 * 1000;
    const items: AttentionNudge[] = [];

    for (const p of projects) {
      if (p.status === "blocked") {
        items.push({
          key: `blocked-proj-${p.id}`,
          kind: "blocker",
          label: p.title,
          detail: "Blocked project",
          href: entityHref(p.id),
        });
      } else if (p.status === "in_progress") {
        const ageDays = Math.floor(
          (nowMs - new Date(p.updated_at).getTime()) / dayMs
        );
        if (ageDays > 14) {
          items.push({
            key: `stale-proj-${p.id}`,
            kind: "stale_project",
            label: p.title,
            detail: `Stale (${ageDays}d since update)`,
            href: entityHref(p.id),
          });
        }
      }
    }

    for (const c of unprocessedCaptures) {
      const ageDays = Math.floor(
        (nowMs - new Date(c.created_at).getTime()) / dayMs
      );
      if (ageDays > 7) {
        items.push({
          key: `stale-cap-${c.id}`,
          kind: "stale_capture",
          label: c.title,
          detail: `Unprocessed (${ageDays}d old)`,
          href: entityHref(c.id),
        });
      }
    }

    for (const e of allEntities) {
      if (e.type !== "meeting" || !e.meta.blockers?.length) continue;
      if (scope === "mine" && !isEntityRelatedToUser(e, myProjectIds)) continue;
      for (const b of e.meta.blockers) {
        if (b.trim()) {
          items.push({
            key: `mtg-blocker-${e.id}-${b.slice(0, 24)}`,
            kind: "blocker",
            label: b,
            detail: `Blocker · ${e.title}`,
            href: entityHref(e.id),
          });
        }
      }
    }

    return items.filter((item) => {
      const snoozedUntil = snoozedNudges[item.key];
      return !snoozedUntil || snoozedUntil < nowMs;
    });
  }, [
    nowMs,
    projects,
    unprocessedCaptures,
    allEntities,
    scope,
    myProjectIds,
    snoozedNudges,
  ]);

  const snoozeNudge = (nudgeKey: string) => {
    const next = { ...snoozedNudges, [nudgeKey]: getSnoozeExpiryMs() };
    setSnoozedNudges(next);
    try {
      window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleToggleTaskDone = async (task: TaskItem) => {
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !task.done }),
      });
      if (res.ok) triggerRefresh();
    } catch {
      // ignore
    }
  };

  const showUnlinkedPanel =
    unlinkedOpenTasks.length > 0 || unprocessedCaptures.length > 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <HomeIcon className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Home
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {visibleProjects.length} projects
            </span>
            {scopedOpenTasks.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)]">
                {scopedOpenTasks.length} open tasks
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {scope === "mine"
              ? `Projects, open tasks, blockers, and pending decisions focused on ${CURRENT_USER_NAME}.`
              : "All workspace projects with open tasks, blockers, decisions, and thin slices."}
          </p>
        </div>

        <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
          <button
            type="button"
            onClick={() => setScope("mine")}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              scope === "mine"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            My Focus
          </button>
          <button
            type="button"
            onClick={() => setScope("all")}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              scope === "all"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            All Workspace
          </button>
        </div>
      </div>

      {/* Proactive Needs Attention Strip */}
      <AttentionNudgesStrip nudges={attentionNudges} onSnooze={snoozeNudge} />

      {/* Filter & Search Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5 flex-wrap">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setStatusFilter(s.value)}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                statusFilter === s.value
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className="w-full rounded-md border bg-[var(--bg-card)] pl-8 pr-7 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Project Grid + Unlinked/Inbox Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className={
            showUnlinkedPanel ? "lg:col-span-8 xl:col-span-9" : "lg:col-span-12"
          }
        >
          {visibleProjects.length === 0 ? (
            <div className="rounded-lg border bg-[var(--bg-card)] p-8 text-center text-xs text-[var(--text-muted)]">
              No projects match
              {searchQuery.trim() ? ` "${searchQuery.trim()}"` : " this filter"}.
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 ${
                showUnlinkedPanel ? "" : "xl:grid-cols-3"
              } gap-4 items-stretch`}
            >
              {visibleProjects.map((project) => {
                const slices = slicesByRoot.get(project.id) || [];
                const projectTasks = tasksByRoot.get(project.id) || [];
                const overdueCount = todayIso
                  ? projectTasks.filter(
                      (t) => t.due_date && t.due_date < todayIso
                    ).length
                  : 0;
                const pendingDecisionsCount =
                  pendingDecisionsByRoot.get(project.id) || 0;
                const blockedSelfOrSlices =
                  (project.status === "blocked" ? 1 : 0) +
                  slices.filter((s) => s.status === "blocked").length;
                const blockersCount =
                  blockedSelfOrSlices +
                  (meetingBlockersByRoot.get(project.id) || 0);

                return (
                  <ProjectSummaryCard
                    key={project.id}
                    project={project}
                    slices={slices}
                    openTasks={projectTasks}
                    overdueCount={overdueCount}
                    pendingDecisionsCount={pendingDecisionsCount}
                    blockersCount={blockersCount}
                    onToggleTaskDone={handleToggleTaskDone}
                  />
                );
              })}
            </div>
          )}
        </div>

        {showUnlinkedPanel && (
          <div className="lg:col-span-4 xl:col-span-3">
            <UnlinkedInboxCard
              unlinkedTasks={unlinkedOpenTasks}
              unprocessedCaptures={unprocessedCaptures}
              onToggleTaskDone={handleToggleTaskDone}
            />
          </div>
        )}
      </div>
    </div>
  );
}
