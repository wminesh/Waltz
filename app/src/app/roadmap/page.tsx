"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/ThemeProvider";
import { StatusBadge } from "@/components/EntityBadge";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { matchesProjectFilter } from "@/lib/project-filter";
import { buildRoadmapQuarters, normalizeQuarter } from "@/lib/quarters";
import type { Entity, ProjectHorizon, TaskItem } from "@/lib/types";
import { AlertOctagon, Map as MapIcon } from "lucide-react";

const HORIZONS: Array<{ key: ProjectHorizon; label: string; desc: string }> = [
  { key: "now", label: "Now", desc: "Active execution & immediate priorities" },
  { key: "next", label: "Next", desc: "Committed upcoming work" },
  { key: "later", label: "Later", desc: "Exploratory & future bets" },
];

export default function RoadmapPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const [projects, setProjects] = useState<Entity[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities?type=project", { signal: controller.signal }).then(
        (r) => (r.ok ? r.json() : null)
      ),
      // Include archived completed tasks so project progress bars don't drop after 5 days
      fetch("/api/tasks?includeArchived=true", {
        signal: controller.signal,
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([pData, tData]) => {
        if (controller.signal.aborted) return;
        if (pData) setProjects(pData.entities || []);
        if (tData) setTasks(tData.tasks || []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const moveProject = async (
    id: string,
    horizon: ProjectHorizon,
    quarter: string
  ) => {
    const prevSnapshot = projects;
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, horizon, quarter } : p))
    );
    try {
      const res = await fetch(`/api/entities/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ horizon, quarter }),
      });
      if (res.ok) {
        triggerRefresh();
      } else {
        setProjects(prevSnapshot);
      }
    } catch {
      setProjects(prevSnapshot);
    }
  };

  const projectsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const filtered = useMemo(
    () =>
      projects.filter((p) => {
        if (statusFilter && p.status !== statusFilter) return false;
        if (
          projectFilter &&
          !matchesProjectFilter(p.id, projectFilter, projects)
        ) {
          return false;
        }
        return true;
      }),
    [projects, statusFilter, projectFilter]
  );

  const quarters = useMemo(() => buildRoadmapQuarters(projects), [projects]);

  const taskStatsByProject = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const t of tasks) {
      if (!t.project_id) continue;
      const prev = map.get(t.project_id) || { total: 0, done: 0 };
      prev.total += 1;
      if (t.done) prev.done += 1;
      map.set(t.project_id, prev);
    }
    return map;
  }, [tasks]);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <MapIcon className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Roadmap Matrix
            </h1>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Now / Next / Later swimlanes across Quarterly columns. Drag &amp;
            drop project cards to reprioritize.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ProjectFilterSelect
            projects={projects}
            value={projectFilter}
            onChange={setProjectFilter}
            includeNoProject={false}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="idea">Idea</option>
            <option value="planned">Planned</option>
            <option value="in_progress">In Progress</option>
            <option value="blocked">Blocked</option>
            <option value="shipped">Shipped</option>
          </select>
        </div>
      </div>

      {/* 2D Matrix */}
      <div className="overflow-x-auto pb-4">
        <div className="min-w-[960px] rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
          <div
            className="grid border-b bg-[var(--bg-inset)]"
            style={{
              gridTemplateColumns: `150px repeat(${quarters.length}, minmax(165px, 1fr))`,
            }}
          >
            <div className="p-3 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)] border-r">
              Horizon
            </div>
            {quarters.map((q) => (
              <div
                key={q}
                className="p-3 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-secondary)] border-r last:border-r-0 tabular-nums"
              >
                {q === "unscheduled" ? "Unscheduled" : q}
              </div>
            ))}
          </div>

          {HORIZONS.map((h) => (
            <div
              key={h.key}
              className="grid border-b last:border-b-0 min-h-[150px]"
              style={{
                gridTemplateColumns: `150px repeat(${quarters.length}, minmax(165px, 1fr))`,
              }}
            >
              <div className="p-3 border-r bg-[var(--bg-inset)]/60 flex flex-col justify-start">
                <span className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  {h.label}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] mt-1">
                  {h.desc}
                </span>
              </div>

              {quarters.map((q) => {
                const cellProjects = filtered.filter((p) => {
                  const pHorizon = p.horizon || "later";
                  const pQuarter = normalizeQuarter(p.quarter);
                  return pHorizon === h.key && pQuarter === q;
                });

                return (
                  <div
                    key={q}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggingId) {
                        void moveProject(draggingId, h.key, q);
                        setDraggingId(null);
                      }
                    }}
                    className="p-2.5 border-r last:border-r-0 space-y-2 hover:bg-[var(--bg-hover)]/40 transition-colors"
                  >
                    {cellProjects.map((p) => {
                      const parent = p.meta.parentProjectId
                        ? projectsById.get(p.meta.parentProjectId)
                        : undefined;
                      const stats = taskStatsByProject.get(p.id);
                      const blockerCount =
                        p.meta.blockers?.filter((b) => b.trim()).length || 0;
                      const pct =
                        stats && stats.total > 0
                          ? Math.round((stats.done / stats.total) * 100)
                          : 0;
                      return (
                        <div
                          key={p.id}
                          draggable
                          onDragStart={() => setDraggingId(p.id)}
                          onDragEnd={() => setDraggingId(null)}
                          className="rounded-md border bg-[var(--bg-app)] p-2.5 shadow-[var(--shadow-sm)] cursor-grab active:cursor-grabbing hover:border-[var(--border-strong)] transition-colors space-y-1.5"
                        >
                          {parent && (
                            <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                              ↳ {parent.title}
                            </div>
                          )}
                          <div className="flex items-start justify-between gap-1.5">
                            <Link
                              href={entityHref(p.id)}
                              className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] leading-snug transition-colors"
                            >
                              {p.title}
                            </Link>
                          </div>
                          <div className="flex items-center justify-between gap-1 flex-wrap">
                            <StatusBadge status={p.status} />
                            {(p.status === "blocked" || blockerCount > 0) && (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-rose-500">
                                <AlertOctagon className="w-2.5 h-2.5" />
                                {blockerCount > 0 ? blockerCount : "Blocked"}
                              </span>
                            )}
                          </div>
                          {stats && stats.total > 0 && (
                            <div className="space-y-1 pt-0.5">
                              <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
                                <span>Tasks</span>
                                <span>
                                  {stats.done}/{stats.total}
                                </span>
                              </div>
                              <div className="h-1 w-full rounded-full bg-[var(--bg-inset)] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          )}
                          {p.meta.summary && (
                            <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                              {p.meta.summary}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
