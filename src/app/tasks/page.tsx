"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/ThemeProvider";
import { cleanTaskTitle } from "@/lib/parser";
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
  X,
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

export default function TasksPage() {
  const { refreshTick, triggerRefresh } = useApp();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [projects, setProjects] = useState<Entity[]>([]);
  const [stakeholders, setStakeholders] = useState<Entity[]>([]);
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [doneFilter, setDoneFilter] = useState<
    "open" | "done" | "all" | "archived"
  >("open");
  const [ownershipFilter, setOwnershipFilter] = useState<
    "all" | "mine" | "others"
  >("all");
  const [projectFilter, setProjectFilter] = useState("");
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
  const [editTitle, setEditTitle] = useState("");
  const [editProjectId, setEditProjectId] = useState("");
  const [editAssignee, setEditAssignee] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editDone, setEditDone] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  const load = useCallback(async () => {
    const [tRes, pRes, sRes] = await Promise.all([
      fetch("/api/tasks?includeArchived=true"),
      fetch("/api/entities?type=project"),
      fetch("/api/entities?type=stakeholder"),
    ]);
    if (tRes.ok) {
      const d = await tRes.json();
      setTasks(d.tasks || []);
    }
    if (pRes.ok) {
      const d = await pRes.json();
      setProjects(d.entities || []);
    }
    if (sRes.ok) {
      const d = await sRes.json();
      setStakeholders(d.entities || []);
    }
  }, []);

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

  useEffect(() => {
    load();
  }, [load, refreshTick]);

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
  ) => {
    await fetch(`/api/tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    triggerRefresh();
  };

  const openEditTask = (t: TaskItem) => {
    setEditingTask(t);
    setEditTitle(cleanTaskTitle(t.title));
    setEditProjectId(t.project_id || "");
    setEditAssignee(t.assignee || "");
    setEditDueDate(t.due_date || "");
    setEditPriority((t.priority as TaskPriority) || "medium");
    setEditDone(t.done);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !editTitle.trim()) return;
    setEditSaving(true);
    try {
      await handleUpdateField(editingTask.id, {
        title: editTitle.trim(),
        project_id: editProjectId || null,
        assignee: editAssignee.trim(),
        due_date: editDueDate,
        priority: editPriority,
        done: editDone,
      });
      setEditingTask(null);
    } finally {
      setEditSaving(false);
    }
  };

  const handleDropToColumn = async (taskId: string, col: KanbanColumnKey) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const patch: Partial<Pick<TaskItem, "priority" | "done">> =
      col === "done"
        ? { done: true }
        : { done: false, priority: col };
    if (
      (col === "done" && task.done) ||
      (col !== "done" && !task.done && task.priority === col)
    ) {
      return;
    }
    // Optimistic update for snappy drag-and-drop
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t))
    );
    await handleUpdateField(taskId, patch);
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    triggerRefresh();
  };

  const isOnMyPlate = (task: TaskItem): boolean => {
    return isTaskOnMyPlate(task);
  };

  const baseProjectFiltered = tasks.filter((t) => {
    if (t.archived_at) return false;
    if (projectFilter && t.project_id !== projectFilter) return false;
    return true;
  });

  const archivedTasks = tasks.filter((t) => {
    if (!t.archived_at) return false;
    if (projectFilter && t.project_id !== projectFilter) return false;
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
        <select
          value={newProjectId}
          onChange={(e) => setNewProjectId(e.target.value)}
          className="rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs"
        >
          <option value="">No Project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <input
          value={newAssignee}
          onChange={(e) => setNewAssignee(e.target.value)}
          placeholder="Owner"
          className="w-28 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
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
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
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
                                href={`/entity/${targetId}`}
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
                              href={`/entity/${t.project_id}`}
                              className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] truncate max-w-[160px]"
                            >
                              {t.project_title}
                            </Link>
                          )}
                          <select
                            value={t.assignee}
                            onChange={(e) =>
                              handleUpdateField(t.id, {
                                assignee: e.target.value,
                              })
                            }
                            aria-label="Task owner"
                            className="rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[11px] text-rose-600 dark:text-rose-400 max-w-[140px]"
                          >
                            <option value="">Unassigned</option>
                            {stakeholders.map((s) => (
                              <option key={s.id} value={s.title}>
                                {s.title}
                              </option>
                            ))}
                            {t.assignee &&
                              !stakeholders.some(
                                (s) =>
                                  s.title.toLowerCase() ===
                                  t.assignee.toLowerCase()
                              ) && (
                                <option value={t.assignee}>
                                  {t.assignee}
                                </option>
                              )}
                          </select>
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
                              href={`/entity/${t.source_entity_id}`}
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
                          <select
                            value={t.priority}
                            onChange={(e) =>
                              handleUpdateField(t.id, {
                                priority: e.target.value as TaskPriority,
                              })
                            }
                            aria-label="Priority"
                            className="rounded border bg-[var(--bg-app)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                          >
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                          </select>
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
                          href={`/entity/${targetId}`}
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
                      {t.project_title && t.project_id && (
                        <Link
                          href={`/entity/${t.project_id}`}
                          className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        >
                          {t.project_title}
                        </Link>
                      )}
                      <select
                        value={t.assignee}
                        onChange={(e) =>
                          handleUpdateField(t.id, {
                            assignee: e.target.value,
                          })
                        }
                        aria-label="Task owner"
                        className="rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[11px] text-rose-600 dark:text-rose-400"
                      >
                        <option value="">Unassigned</option>
                        {stakeholders.map((s) => (
                          <option key={s.id} value={s.title}>
                            {s.title}
                          </option>
                        ))}
                        {t.assignee &&
                          !stakeholders.some(
                            (s) =>
                              s.title.toLowerCase() ===
                              t.assignee.toLowerCase()
                          ) && (
                            <option value={t.assignee}>{t.assignee}</option>
                          )}
                      </select>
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
                          href={`/entity/${t.source_entity_id}`}
                          className="inline-flex items-center gap-0.5 hover:text-[var(--accent-text)]"
                        >
                          From: {t.source_entity_title}
                          <ArrowUpRight className="w-3 h-3" />
                        </Link>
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
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[10vh] px-4"
          onClick={() => setEditingTask(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="text-sm font-semibold">Edit Action Item</div>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-muted)]">
                  Task Title
                </label>
                <input
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--text-muted)]">
                    Project
                  </label>
                  <select
                    value={editProjectId}
                    onChange={(e) => setEditProjectId(e.target.value)}
                    className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="">No project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--text-muted)]">
                    Owner / Assignee
                  </label>
                  <select
                    value={editAssignee}
                    onChange={(e) => setEditAssignee(e.target.value)}
                    className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {stakeholders.map((s) => (
                      <option key={s.id} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                    {editAssignee &&
                      !stakeholders.some(
                        (s) =>
                          s.title.toLowerCase() === editAssignee.toLowerCase()
                      ) && (
                        <option value={editAssignee}>{editAssignee}</option>
                      )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--text-muted)]">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--text-muted)]">
                    Priority
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) =>
                      setEditPriority(e.target.value as TaskPriority)
                    }
                    className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editDone}
                  onChange={(e) => setEditDone(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                Mark as completed
              </label>

              {editingTask.source_entity_id && editingTask.source_entity_title && (
                <div className="text-xs text-[var(--text-muted)] pt-1">
                  Source:{" "}
                  <Link
                    href={`/entity/${editingTask.source_entity_id}`}
                    className="text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5"
                  >
                    {editingTask.source_entity_title}
                    <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t">
                <button
                  type="button"
                  onClick={async () => {
                    const id = editingTask.id;
                    setEditingTask(null);
                    await handleDelete(id);
                  }}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                >
                  Delete Task
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingTask(null)}
                    className="px-3 py-1.5 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving || !editTitle.trim()}
                    className="px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-fg)] text-xs font-medium"
                  >
                    {editSaving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
