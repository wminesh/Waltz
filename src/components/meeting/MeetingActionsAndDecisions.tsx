"use client";

import React, { useState } from "react";
import Link from "next/link";
import { StatusBadge } from "../EntityBadge";
import { EditTaskModal } from "../EditTaskModal";
import { AssigneeSelect } from "../AssigneeSelect";
import { ProjectSelect } from "../ProjectSelect";
import { TaskContextMenu } from "../TaskContextMenu";
import { cleanTaskTitle } from "@/lib/parser";
import type { Entity, TaskItem } from "@/lib/types";
import { Edit3, GitCommitHorizontal, ListChecks, Plus } from "lucide-react";

interface MeetingActionsAndDecisionsProps {
  entity: Entity;
  tasks: TaskItem[];
  decisions: Entity[];
  projects: Entity[];
  stakeholders: Entity[];
  onToggleTask: (task: TaskItem) => Promise<void>;
  onRefresh: () => void;
}

export function MeetingActionsAndDecisions({
  entity,
  tasks,
  decisions,
  projects,
  stakeholders,
  onToggleTask,
  onRefresh,
}: MeetingActionsAndDecisionsProps) {
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    task: TaskItem;
    position: { x: number; y: number };
  } | null>(null);

  const [addingTask, setAddingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskProjectId, setTaskProjectId] = useState(entity.meta.projectId || "");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDue, setTaskDue] = useState("");

  const [addingDecision, setAddingDecision] = useState(false);
  const [decTitle, setDecTitle] = useState("");
  const [decProjectId, setDecProjectId] = useState(entity.meta.projectId || "");
  const [decSummary, setDecSummary] = useState("");
  const [decError, setDecError] = useState("");

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: taskTitle.trim(),
        assignee: taskAssignee.trim(),
        due_date: taskDue,
        source_entity_id: entity.id,
        project_id: taskProjectId || null,
      }),
    });
    if (res.ok) {
      setTaskTitle("");
      setTaskProjectId(entity.meta.projectId || "");
      setTaskAssignee("");
      setTaskDue("");
      setAddingTask(false);
      onRefresh();
    }
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecError("");
    if (!decTitle.trim()) return;
    const targetProjectId = decProjectId || entity.meta.projectId || "";
    if (!targetProjectId) {
      setDecError("Please select a project for this decision.");
      return;
    }
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "decision",
        title: decTitle.trim(),
        status: "proposed",
        meta: {
          date: entity.meta.date || new Date().toISOString().slice(0, 10),
          projectId: targetProjectId,
          meetingId: entity.id,
          decision: decSummary.trim() || decTitle.trim(),
        },
        body: "",
      }),
    });
    if (res.ok) {
      setDecTitle("");
      setDecSummary("");
      setAddingDecision(false);
      onRefresh();
    } else {
      const err = await res.json().catch(() => null);
      setDecError(err?.error || "Failed to log decision.");
    }
  };

  return (
    <>
      {/* 4. Action Items */}
      <section
        id="meeting-section-actions"
        data-section="actions"
        className="scroll-mt-14 space-y-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ListChecks className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Action Items ({tasks.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setTaskProjectId((prev) => prev || entity.meta.projectId || "");
              setAddingTask((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="w-3 h-3" />
            Add Action Item
          </button>
        </div>

        {addingTask && (
          <form
            onSubmit={handleCreateTask}
            className="rounded-xl border bg-[var(--bg-card)] p-3 flex flex-wrap items-center gap-2"
          >
            <input
              autoFocus
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Action item..."
              className="flex-1 min-w-[200px] rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <ProjectSelect
              value={taskProjectId}
              projects={projects}
              onChange={setTaskProjectId}
              ariaLabel="Action item project"
              className="w-40 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <AssigneeSelect
              value={taskAssignee}
              stakeholders={stakeholders}
              onChange={setTaskAssignee}
              ariaLabel="Action item owner"
              className="w-36 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
            >
              Save
            </button>
          </form>
        )}

        <div className="rounded-xl border bg-[var(--bg-card)] divide-y">
          {tasks.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No action items linked to this meeting yet.
            </p>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    task: t,
                    position: { x: e.clientX, y: e.clientY },
                  });
                }}
                className="flex items-center gap-3 px-4 py-2.5"
              >
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => void onToggleTask(t)}
                  className="h-4 w-4 rounded accent-indigo-500 cursor-pointer"
                />
                <span
                  className={`flex-1 text-xs ${
                    t.done
                      ? "line-through text-[var(--text-muted)]"
                      : "text-[var(--text-primary)]"
                  }`}
                >
                  {cleanTaskTitle(t.title)}
                </span>
                <ProjectSelect
                  value={t.project_id || ""}
                  projects={projects}
                  onChange={async (nextProjectId) => {
                    await fetch(`/api/tasks/${t.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        project_id: nextProjectId || null,
                      }),
                    });
                    onRefresh();
                  }}
                  ariaLabel="Action item project"
                  className="rounded border bg-[var(--bg-app)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] max-w-[160px]"
                />
                <AssigneeSelect
                  value={t.assignee}
                  stakeholders={stakeholders}
                  onChange={async (nextAssignee) => {
                    await fetch(`/api/tasks/${t.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ assignee: nextAssignee }),
                    });
                    onRefresh();
                  }}
                  ariaLabel="Action item owner"
                  className="rounded border bg-[var(--bg-app)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] max-w-[140px]"
                />
                {t.due_date && (
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {t.due_date}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setEditingTask(t)}
                  title="Edit action item (date, owner, priority)"
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {editingTask && (
          <EditTaskModal
            task={editingTask}
            projects={projects}
            stakeholders={stakeholders}
            onClose={() => setEditingTask(null)}
            onSaved={onRefresh}
          />
        )}

        <TaskContextMenu
          task={contextMenu?.task || null}
          position={contextMenu?.position || null}
          projects={projects}
          stakeholders={stakeholders}
          onClose={() => setContextMenu(null)}
          onEdit={(task) => setEditingTask(task)}
          onAssign={async (task, nextAssignee) => {
            await fetch(`/api/tasks/${task.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ assignee: nextAssignee }),
            });
            onRefresh();
          }}
          onLinkProject={async (task, nextProjectId) => {
            await fetch(`/api/tasks/${task.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ project_id: nextProjectId || null }),
            });
            onRefresh();
          }}
          onDelete={async (task) => {
            await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
            onRefresh();
          }}
        />
      </section>

      {/* 5. Decisions */}
      <section
        id="meeting-section-decisions"
        data-section="decisions"
        className="scroll-mt-14 space-y-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <GitCommitHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Decisions ({decisions.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setDecProjectId((prev) => prev || entity.meta.projectId || "");
              setAddingDecision((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="w-3 h-3" />
            Log Decision
          </button>
        </div>

        {addingDecision && (
          <form
            onSubmit={handleCreateDecision}
            className="rounded-xl border bg-[var(--bg-card)] p-3 space-y-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                autoFocus
                required
                value={decTitle}
                onChange={(e) => setDecTitle(e.target.value)}
                placeholder="Decision title..."
                className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              />
              <select
                required
                value={decProjectId}
                onChange={(e) => {
                  setDecProjectId(e.target.value);
                  if (decError) setDecError("");
                }}
                className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              >
                <option value="">Select Project (required)...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <input
              value={decSummary}
              onChange={(e) => setDecSummary(e.target.value)}
              placeholder="Decision summary / rationale (optional)..."
              className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            {decError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {decError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingDecision(false)}
                className="px-2.5 py-1 text-xs rounded hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!decProjectId || !decTitle.trim()}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                Save Decision
              </button>
            </div>
          </form>
        )}

        <div className="rounded-xl border bg-[var(--bg-card)] divide-y">
          {decisions.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No decisions logged from this meeting yet.
            </p>
          ) : (
            decisions.map((d) => (
              <Link
                key={d.id}
                href={`/entity/${d.id}`}
                className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]/40"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    {d.title}
                  </div>
                  {d.meta.decision && (
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      {d.meta.decision}
                    </p>
                  )}
                </div>
                <StatusBadge status={d.status} />
              </Link>
            ))
          )}
        </div>
      </section>
    </>
  );
}
