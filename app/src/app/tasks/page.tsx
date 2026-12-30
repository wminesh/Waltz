"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/ThemeProvider";
import { EditTaskModal } from "@/components/EditTaskModal";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { ProjectSelect } from "@/components/ProjectSelect";
import { AssigneeSelect } from "@/components/AssigneeSelect";
import { TaskContextMenu } from "@/components/TaskContextMenu";
import { cleanTaskTitle } from "@/lib/parser";
import { matchesProjectFilter } from "@/lib/project-filter";
import { isTaskOnMyPlate } from "@/lib/user";
import {
  buildTeamsChatUrl,
  findStakeholderByName,
  resolveStakeholderTeamsInput,
} from "@/lib/teams";
import type { Entity, TaskItem } from "@/lib/types";
import {
  ArrowUpRight,
  CheckSquare,
  Columns3,
  List,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

type TaskPriority = "high" | "medium" | "low";
type KanbanColumnKey = TaskPriority | "done";

const KANBAN_COLUMNS: Array<{
  key: KanbanColumnKey;
  label: string;
  dotClass: string;
  headerBgClass: string;
}> = [
  {
    key: "high",
    label: "High Priority",
    dotClass: "bg-rose-500",
    headerBgClass: "border-t-2 border-t-rose-500",
  },
  {
    key: "medium",
    label: "Medium Priority",
    dotClass: "bg-amber-500",
    headerBgClass: "border-t-2 border-t-amber-500",
  },
  {
    key: "low",
    label: "Low Priority",
    dotClass: "bg-sky-500",
    headerBgClass: "border-t-2 border-t-sky-500",
  },
  {
    key: "done",
    label: "Done",
    dotClass: "bg-emerald-500",
    headerBgClass: "border-t-2 border-t-emerald-500",
  },
];

function formatCompletedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function TasksPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [projects, setProjects] = useState<Entity[]>([]);
  const [meetings, setMeetings] = useState<Entity[]>([]);
  const [stakeholders, setStakeholders] = useState<Entity[]>([]);
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [doneFilter, setDoneFilter] = useState<
    "open" | "done" | "all" | "archived"
  >("open");
  const [ownershipFilter, setOwnershipFilter] = useState<
    "all" | "mine" | "others"
  >("all");
  const [projectFilter, setProjectFilter] = useState("");
  const [meetingFilter, setMeetingFilter] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanColumnKey | null>(null);

  // Quick add
  const [newTitle, setNewTitle] = useState("");
  const [newProjectId, setNewProjectId] = useState("");
  const [newAssignee, setNewAssignee] = useState("");
  const [newDueDate, setNewDueDate] = useState("");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");

  // Task detail / edit modal
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    task: TaskItem;
    position: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/tasks?includeArchived=true", { signal: controller.signal }),
      fetch("/api/entities?type=project", { signal: controller.signal }),
      fetch("/api/entities?type=meeting", { signal: controller.signal }),
      fetch("/api/entities?type=stakeholder", { signal: controller.signal }),
    ])
      .then(async ([tRes, pRes, mRes, sRes]) => {
        if (controller.signal.aborted) return;
        if (tRes.ok) {
          const d = await tRes.json();
          setTasks(d.tasks || []);
        }
        if (pRes.ok) {
          const d = await pRes.json();
          setProjects(d.entities || []);
        }
        if (mRes.ok) {
          const d = await mRes.json();
          const sorted = [...((d.entities || []) as Entity[])].sort((a, b) =>
            a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
          );
          setMeetings(sorted);
        }
        if (sRes.ok) {
          const d = await sRes.json();
          setStakeholders(d.entities || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const getTaskTeamsUrl = (task: TaskItem): string | null => {
    const stk = findStakeholderByName(stakeholders, task.assignee);
    if (!stk) return null;
    const duePart = task.due_date ? ` (due ${task.due_date})` : "";
    const title = cleanTaskTitle(task.title);
    return buildTeamsChatUrl(
      resolveStakeholderTeamsInput(stk),
      `Quick reminder on task: "${title}"${duePart}`
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newTitle.trim(),
        project_id: newProjectId || null,
        assignee: newAssignee.trim(),
        due_date: newDueDate,
        priority: newPriority,
      }),
    });
    if (res.ok) {
      setNewTitle("");
      setNewAssignee("");
      setNewDueDate("");
      triggerRefresh();
    }
  };

  const handleToggle = async (task: TaskItem) => {
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: !task.done }),
    });
    triggerRefresh();
  };

  const handleUpdateField = async (
    id: string,
    patch: Partial<
      Pick<
        TaskItem,
        "title" | "project_id" | "priority" | "due_date" | "done" | "assignee"
      >
    >
  ): Promise<boolean> => {
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        triggerRefresh();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const openEditTask = (t: TaskItem) => {
    setEditingTask(t);
  };

  const handleDropToColumn = async (taskId: string, col: KanbanColumnKey) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const patch: Partial<Pick<TaskItem, "priority" | "done">> =
      col === "done" ? { done: true } : { done: false, priority: col };
    if (
      (col === "done" && task.done) ||
      (col !== "done" && !task.done && task.priority === col)
    ) {
      return;
    }
    const prevSnapshot = task;
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t))
    );
    const ok = await handleUpdateField(taskId, patch);
    if (!ok) {
      // Rollback optimistic update on failure
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? prevSnapshot : t))
      );
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    triggerRefresh();
  };

  const isOnMyPlate = (task: TaskItem): boolean => {
    return isTaskOnMyPlate(task);
  };

  const matchesMeetingFilter = (task: TaskItem): boolean => {
    if (!meetingFilter) return true;
    if (meetingFilter === "__none__") {
      return !task.source_entity_id || task.source_entity_type !== "meeting";
    }
    return task.source_entity_id === meetingFilter;
  };

  const baseProjectFiltered = tasks.filter((t) => {
    if (t.archived_at) return false;
    if (!matchesProjectFilter(t.project_id, projectFilter, projects)) {
      return false;
    }
    if (!matchesMeetingFilter(t)) return false;
    return true;
  });

  const archivedTasks = tasks.filter((t) => {
    if (!t.archived_at) return false;
    if (!matchesProjectFilter(t.project_id, projectFilter, projects)) {
      return false;
    }
    if (!matchesMeetingFilter(t)) return false;
    if (ownershipFilter === "mine") return isOnMyPlate(t);
    if (ownershipFilter === "others") return !isOnMyPlate(t);
    return true;
  });

  const mineCount = baseProjectFiltered.filter((t) => isOnMyPlate(t)).length;
  const othersCount = baseProjectFiltered.length - mineCount;

  const projectFiltered = baseProjectFiltered.filter((t) => {
    if (ownershipFilter === "mine") return isOnMyPlate(t);
    if (ownershipFilter === "others") return !isOnMyPlate(t);
    return true;
  });

  const listFiltered =
    doneFilter === "archived"
      ? archivedTasks
      : projectFiltered.filter((t) => {
          if (doneFilter === "open" && t.done) return false;
          if (doneFilter === "done" && !t.done) return false;
          return true;
        });

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <CheckSquare className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Action Items &amp; Tasks
            </h1>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Drag cards between columns to update priority or mark done. Includes
            auto-synced{" "}
            <code className="px-1 py-0.5 rounded border bg-[var(--bg-inset)] font-mono text-[11px]">
              - [ ]
            </code>{" "}
            checkboxes from Meetings, Captures, and Notes.
          </p>
        </div>

        <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("board")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
              viewMode === "board"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
              viewMode === "list"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            List
          </button>
        </div>
      </div>

      {/* Quick Add Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-3 flex flex-wrap items-center gap-2"
      >
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add action item..."
          className="flex-1 min-w-[200px] rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
        />
        <ProjectSelect
          value={newProjectId}
          projects={projects}
          onChange={setNewProjectId}
          ariaLabel="New task project"
          className="rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs max-w-[180px]"
        />
        <AssigneeSelect
          value={newAssignee}
          stakeholders={stakeholders}
          onChange={setNewAssignee}
          ariaLabel="New task owner"
          className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs min-w-[130px] max-w-[170px]"
        />
        <input
          type="date"
          value={newDueDate}
          onChange={(e) => setNewDueDate(e.target.value)}
          className="rounded-lg border bg-[var(--bg-app)] px-2 py-1.5 text-xs"
        />
        <select
          value={newPriority}
          onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
          className="rounded-lg border bg-[var(--bg-app)] px-2 py-1.5 text-xs"
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </form>

      {/* Filters */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
            {(
              [
                ["all", `All (${baseProjectFiltered.length})`],
                ["mine", `On My Plate (${mineCount})`],
                ["others", `Not on My Plate (${othersCount})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setOwnershipFilter(k)}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                  ownershipFilter === k
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {viewMode === "list" ? (
            <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
              {(
                [
                  ["open", "Open"],
                  ["done", "Done"],
                  ["all", "All"],
                  ["archived", `Archived (${archivedTasks.length})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDoneFilter(k)}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    doneFilter === k
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-3 font-mono tabular-nums text-xs text-[var(--text-muted)]">
              <span>
                {projectFiltered.filter((t) => !t.done).length} open ·{" "}
                {projectFiltered.filter((t) => t.done).length} done
              </span>
              {archivedTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("list");
                    setDoneFilter("archived");
                  }}
                  className="text-[var(--accent-text)] hover:underline"
                >
                  {archivedTasks.length} archived
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ProjectFilterSelect
            projects={projects}
            value={projectFilter}
            onChange={setProjectFilter}
          />
          <select
            value={meetingFilter}
            onChange={(e) => setMeetingFilter(e.target.value)}
            aria-label="Filter by meeting"
            className="rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs max-w-[220px]"
          >
            <option value="">All Meetings</option>
            <option value="__none__">No Meeting</option>
            {meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {viewMode === "board" ? (
        /* Kanban Board */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = projectFiltered.filter((t) =>
              col.key === "done"
                ? t.done
                : !t.done && t.priority === col.key
            );
            const isDragOver = dragOverCol === col.key;

            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.key) setDragOverCol(col.key);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.key) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  if (draggingId) {
                    handleDropToColumn(draggingId, col.key);
                    setDraggingId(null);
                  }
                }}
                className={`rounded-lg border bg-[var(--bg-inset)]/70 flex flex-col min-h-[340px] transition-colors ${
                  col.headerBgClass
                } ${isDragOver ? "ring-2 ring-[var(--accent-border)] bg-[var(--bg-hover)]/50" : ""}`}
              >
                <div className="flex items-center justify-between px-3.5 py-2.5 border-b">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${col.dotClass}`} />
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-primary)]">
                      {col.label}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums rounded bg-[var(--bg-card)] border px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    {colTasks.length}
                  </span>
                </div>

                <div className="p-2.5 space-y-2.5 flex-1">
                  {colTasks.length === 0 ? (
                    <div className="rounded-md border border-dashed p-4 text-center text-[11px] text-[var(--text-muted)]">
                      Drop tasks here
                    </div>
                  ) : (
                    colTasks.map((t) => (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={() => setDraggingId(t.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverCol(null);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            task: t,
                            position: { x: e.clientX, y: e.clientY },
                          });
                        }}
                        className={`rounded-md border bg-[var(--bg-card)] p-3 shadow-[var(--shadow-sm)] space-y-2 cursor-grab active:cursor-grabbing hover:border-[var(--border-strong)] transition-all ${
                          draggingId === t.id ? "opacity-50" : ""
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={t.done}
                            onChange={() => handleToggle(t)}
                            className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                          />
                          {(() => {
                            const targetId = t.source_entity_id || t.project_id;
                            const titleCls = `text-xs font-medium leading-snug flex-1 min-w-0 ${
                              t.done
                                ? "line-through text-[var(--text-muted)]"
                                : "text-[var(--text-primary)]"
                            }`;
                            return targetId ? (
                              <Link
                                href={entityHref(targetId)}
                                title="Open source page"
                                className={`${titleCls} hover:text-[var(--accent-text)] hover:underline`}
                              >
                                {cleanTaskTitle(t.title)}
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditTask(t)}
                                className={`${titleCls} text-left hover:text-[var(--accent-text)] hover:underline`}
                              >
                                {cleanTaskTitle(t.title)}
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => openEditTask(t)}
                            title="Edit task details"
                            className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            title="Delete task"
                            className="p-0.5 rounded hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-[var(--text-muted)]">
                          {t.project_title && t.project_id && (
                            <Link
                              href={entityHref(t.project_id)}
                              className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] truncate max-w-[160px]"
                            >
                              {t.project_title}
                            </Link>
                          )}
                          {t.assignee ? (
                            <span className="rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[11px] text-rose-600 dark:text-rose-400 truncate max-w-[140px]">
                              {t.assignee}
                            </span>
                          ) : (
                            <span className="rounded border border-dashed px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                              Unassigned
                            </span>
                          )}
                          {(() => {
                            const teamsUrl = getTaskTeamsUrl(t);
                            return teamsUrl ? (
                              <a
                                href={teamsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Send Teams reminder to ${t.assignee}`}
                                className="inline-flex items-center gap-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                              >
                                <MessageSquare className="w-3 h-3" />
                                Teams
                              </a>
                            ) : null;
                          })()}
                          {t.source_entity_id && t.source_entity_title && (
                            <Link
                              href={entityHref(t.source_entity_id)}
                              className="inline-flex items-center gap-0.5 hover:text-[var(--accent-text)] truncate max-w-[180px]"
                            >
                              {t.source_entity_title}
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                            </Link>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t">
                          <input
                            type="date"
                            value={t.due_date}
                            onChange={(e) =>
                              handleUpdateField(t.id, {
                                due_date: e.target.value,
                              })
                            }
                            aria-label="Due date"
                            className="rounded border bg-[var(--bg-app)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                          />
                          {t.done && t.updated_at && (
                            <span
                              title={`Completed on ${new Date(t.updated_at).toLocaleString()}`}
                              className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 truncate"
                            >
                              Done {formatCompletedAt(t.updated_at)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Task List */
        <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] divide-y">
          {listFiltered.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              No tasks match this filter.
            </div>
          ) : (
            listFiltered.map((t) => (
              <div
                key={t.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    task: t,
                    position: { x: e.clientX, y: e.clientY },
                  });
                }}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={() => handleToggle(t)}
                    className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)] cursor-pointer"
                  />
                  <div className="min-w-0">
                    {(() => {
                      const targetId = t.source_entity_id || t.project_id;
                      const titleCls = `text-sm font-medium ${
                        t.done
                          ? "line-through text-[var(--text-muted)]"
                          : "text-[var(--text-primary)]"
                      }`;
                      return targetId ? (
                        <Link
                          href={entityHref(targetId)}
                          title="Open source page"
                          className={`${titleCls} hover:text-[var(--accent-text)] hover:underline`}
                        >
                          {cleanTaskTitle(t.title)}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEditTask(t)}
                          className={`${titleCls} text-left hover:text-[var(--accent-text)] hover:underline`}
                        >
                          {cleanTaskTitle(t.title)}
                        </button>
                      );
                    })()}
                    <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-[var(--text-muted)]">
                      <ProjectSelect
                        value={t.project_id || ""}
                        projects={projects}
                        onChange={(nextProjectId) =>
                          void handleUpdateField(t.id, {
                            project_id: nextProjectId || null,
                          })
                        }
                        ariaLabel="Task project"
                        className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 text-[11px] max-w-[180px]"
                      />
                      <AssigneeSelect
                        value={t.assignee}
                        stakeholders={stakeholders}
                        onChange={(assignee) =>
                          void handleUpdateField(t.id, { assignee })
                        }
                      />
                      {(() => {
                        const teamsUrl = getTaskTeamsUrl(t);
                        return teamsUrl ? (
                          <a
                            href={teamsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Send Teams reminder to ${t.assignee}`}
                            className="inline-flex items-center gap-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                          >
                            <MessageSquare className="w-3 h-3" />
                            Teams
                          </a>
                        ) : null;
                      })()}
                      {t.source_entity_id && t.source_entity_title && (
                        <Link
                          href={entityHref(t.source_entity_id)}
                          className="inline-flex items-center gap-0.5 hover:text-[var(--accent-text)]"
                        >
                          From: {t.source_entity_title}
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
                      )}
                      {t.done && t.updated_at && (
                        <span
                          title={`Completed on ${new Date(t.updated_at).toLocaleString()}`}
                          className="font-mono text-emerald-600 dark:text-emerald-400"
                        >
                          Completed {formatCompletedAt(t.updated_at)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={t.priority}
                    onChange={(e) =>
                      handleUpdateField(t.id, {
                        priority: e.target.value as TaskPriority,
                      })
                    }
                    className="rounded border bg-[var(--bg-app)] px-2 py-1 text-[11px]"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <input
                    type="date"
                    value={t.due_date}
                    onChange={(e) =>
                      handleUpdateField(t.id, { due_date: e.target.value })
                    }
                    className="rounded border bg-[var(--bg-app)] px-2 py-1 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => openEditTask(t)}
                    title="Edit task details"
                    className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t.id)}
                    title="Delete task"
                    className="p-1 rounded hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {editingTask && (
        <EditTaskModal
          task={editingTask}
          projects={projects}
          stakeholders={stakeholders}
          onClose={() => setEditingTask(null)}
          onSaved={triggerRefresh}
        />
      )}

      <TaskContextMenu
        task={contextMenu?.task || null}
        position={contextMenu?.position || null}
        projects={projects}
        stakeholders={stakeholders}
        onClose={() => setContextMenu(null)}
        onEdit={(task) => openEditTask(task)}
        onAssign={async (task, assignee) => {
          await handleUpdateField(task.id, { assignee });
        }}
        onLinkProject={async (task, nextProjectId) => {
          await handleUpdateField(task.id, {
            project_id: nextProjectId || null,
          });
        }}
        onDelete={async (task) => {
          await handleDelete(task.id);
        }}
      />
    </div>
  );
}
