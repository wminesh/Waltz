"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWorkspace } from "@/components/ThemeProvider";
import { StatusBadge } from "@/components/EntityBadge";
import { QuarterSelect } from "@/components/QuarterSelect";
import { EntityMergePanel } from "@/components/EntityMergePanel";
import { getRollingQuarters } from "@/lib/quarters";
import type {
  Entity,
  ProjectHorizon,
  ProjectStatus,
  TaskItem,
} from "@/lib/types";
import { CheckSquare, FolderKanban, GitMerge, Plus, Search, X } from "lucide-react";

const STATUSES: Array<{ value: ProjectStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "in_progress", label: "In Progress" },
  { value: "planned", label: "Planned" },
  { value: "idea", label: "Idea" },
  { value: "blocked", label: "Blocked" },
  { value: "shipped", label: "Shipped" },
];

export default function ProjectsPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const router = useRouter();
  const [projects, setProjects] = useState<Entity[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [merging, setMerging] = useState(false);
  const [mergeSuccess, setMergeSuccess] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newHorizon, setNewHorizon] = useState<ProjectHorizon>("now");
  const [newQuarter, setNewQuarter] = useState(
    () => getRollingQuarters(new Date(), 1)[0]
  );
  const [newSummary, setNewSummary] = useState("");
  const [newParentId, setNewParentId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities?type=project", { signal: controller.signal }),
      fetch("/api/tasks", { signal: controller.signal }),
    ])
      .then(async ([pRes, tRes]) => {
        if (controller.signal.aborted) return;
        if (pRes.ok) {
          const d = await pRes.json();
          setProjects(d.entities || []);
        }
        if (tRes.ok) {
          const d = await tRes.json();
          setTasks(d.tasks || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "project",
        title: newTitle.trim(),
        status: "planned",
        horizon: newHorizon,
        quarter: newQuarter,
        meta: {
          summary: newSummary.trim(),
          parentProjectId: newParentId || undefined,
        },
        body: newSummary.trim() ? `## Summary\n${newSummary.trim()}\n` : "",
      }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      setNewTitle("");
      setNewSummary("");
      setNewParentId("");
      setCreating(false);
      triggerRefresh();
      router.push(entityHref(entity.id));
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filtered = projects.filter((p) => {
    if (statusFilter && p.status !== statusFilter) return false;
    if (!q) return true;
    const hay = [p.title, p.meta.summary, p.meta.owner, p.quarter]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const taskCountsByProject = new Map<
    string,
    { open: number; total: number }
  >();
  for (const t of tasks) {
    if (!t.project_id) continue;
    const prev = taskCountsByProject.get(t.project_id) || {
      open: 0,
      total: 0,
    };
    prev.total += 1;
    if (!t.done) prev.open += 1;
    taskCountsByProject.set(t.project_id, prev);
  }
  const slicesByParent = new Map<string, Entity[]>();
  for (const p of projects) {
    if (p.meta.parentProjectId) {
      const arr = slicesByParent.get(p.meta.parentProjectId) || [];
      arr.push(p);
      slicesByParent.set(p.meta.parentProjectId, arr);
    }
  }

  const displayList =
    statusFilter || q
      ? filtered
      : filtered.filter(
          (p) =>
            !p.meta.parentProjectId || !projectMap.has(p.meta.parentProjectId)
        );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <FolderKanban className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Projects
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {filtered.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Track initiatives, briefs, linked meetings, decisions, and action
            items.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {projects.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setMergeSuccess("");
                setMerging((m) => !m);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-sm)] transition-colors"
            >
              <GitMerge className="w-3.5 h-3.5" />
              Merge
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMerging(false);
              setCreating((c) => !c);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Project
          </button>
        </div>
      </div>

      {mergeSuccess && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{mergeSuccess}</span>
          <button
            type="button"
            onClick={() => setMergeSuccess("")}
            className="text-[11px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {merging && (
        <EntityMergePanel
          heading="Merge Duplicate Projects"
          description="Moves all tasks, decisions, meetings, thin slices, wiki-links, and notes from the duplicate project into the kept project, then deletes the duplicate."
          entityNoun="project"
          endpoint="/api/projects/merge"
          items={projects}
          onMerged={(msg) => {
            setMergeSuccess(msg);
            setMerging(false);
            triggerRefresh();
          }}
          onClose={() => setMerging(false)}
        />
      )}

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
        >
          <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            New Project Brief
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                autoFocus
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Project name..."
                className="sm:col-span-2 rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
              />
              <select
                value={newHorizon}
                onChange={(e) =>
                  setNewHorizon(e.target.value as ProjectHorizon)
                }
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              >
                <option value="now">Now</option>
                <option value="next">Next</option>
                <option value="later">Later</option>
              </select>
              <QuarterSelect value={newQuarter} onChange={setNewQuarter} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="One-line goal or summary..."
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <select
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              >
                <option value="">
                  Top-level Project (or pick Parent to make a Slice)
                </option>
                {projects
                  .filter((p) => !p.meta.parentProjectId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      Slice of: {p.title}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-3 py-1.5 text-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium shadow-[var(--shadow-sm)]"
              >
                Create Project
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Status Filter & Search */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5 flex-wrap">
          {STATUSES.map((s) => (
            <button
              key={s.label}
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

      {/* Project Cards */}
      {displayList.length === 0 ? (
        <div className="rounded-lg border bg-[var(--bg-card)] p-8 text-center text-xs text-[var(--text-muted)]">
          No projects match{q ? ` "${searchQuery.trim()}"` : " this filter"}.
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {displayList.map((p) => {
          const slices = slicesByParent.get(p.id) || [];
          const shippedCount = slices.filter(
            (s) => s.status === "shipped"
          ).length;
          const parent = p.meta.parentProjectId
            ? projectMap.get(p.meta.parentProjectId)
            : undefined;
          const taskCounts = taskCountsByProject.get(p.id) || {
            open: 0,
            total: 0,
          };

          return (
            <div
              key={p.id}
              className="rounded-lg border bg-[var(--bg-card)] p-4 shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                {parent && (
                  <Link
                    href={entityHref(parent.id)}
                    className="inline-block font-mono text-[10px] text-[var(--text-muted)] hover:text-[var(--accent-text)]"
                  >
                    ↳ Slice of {parent.title}
                  </Link>
                )}
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={entityHref(p.id)}
                    className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors"
                  >
                    {p.title}
                  </Link>
                  <StatusBadge status={p.status} />
                </div>
                {p.meta.summary && (
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {p.meta.summary}
                  </p>
                )}

                {!statusFilter && slices.length > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                      <span>Slices ({slices.length})</span>
                      <span>
                        {shippedCount}/{slices.length} shipped
                      </span>
                    </div>
                    <div className="space-y-1 border-l-2 border-[var(--border)] pl-2.5">
                      {slices.map((sl) => (
                        <Link
                          key={sl.id}
                          href={entityHref(sl.id)}
                          className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-xs hover:bg-[var(--bg-hover)] transition-colors"
                        >
                          <span className="truncate text-[var(--text-primary)]">
                            ↳ {sl.title}
                          </span>
                          <StatusBadge status={sl.status} />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t text-[11px] text-[var(--text-muted)]">
                <div className="flex items-center gap-1.5 font-mono">
                  {p.horizon && (
                    <span className="uppercase text-[10px] font-medium px-1.5 py-0.5 rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)]">
                      {p.horizon}
                    </span>
                  )}
                  {p.quarter && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-inset)] tabular-nums">
                      {p.quarter}
                    </span>
                  )}
                  <span
                    className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-inset)] tabular-nums text-[var(--text-secondary)]"
                    title={`${taskCounts.open} open of ${taskCounts.total} total tasks`}
                  >
                    <CheckSquare className="w-2.5 h-2.5" />
                    {taskCounts.open}/{taskCounts.total} tasks
                  </span>
                </div>
                {p.tags && p.tags.length > 0 && (
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    {p.tags.slice(0, 3).map((t) => (
                      <span key={t} className="text-[var(--status-info)]">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}
