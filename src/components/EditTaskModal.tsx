"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { cleanTaskTitle } from "@/lib/parser";
import { groupProjectsWithSlices } from "@/lib/project-filter";
import type { Entity, TaskItem } from "@/lib/types";
import { ArrowUpRight, X } from "lucide-react";

type TaskPriority = "high" | "medium" | "low";

interface EditTaskModalProps {
  task: TaskItem;
  projects: Entity[];
  stakeholders: Entity[];
  onClose: () => void;
  onSaved: () => void;
  onDeleted?: () => void;
}

export function EditTaskModal({
  task,
  projects,
  stakeholders,
  onClose,
  onSaved,
  onDeleted,
}: EditTaskModalProps) {
  const [title, setTitle] = useState(() => cleanTaskTitle(task.title));
  const [projectId, setProjectId] = useState(task.project_id || "");
  const [assignee, setAssignee] = useState(task.assignee || "");
  const [dueDate, setDueDate] = useState(task.due_date || "");
  const [priority, setPriority] = useState<TaskPriority>(
    (task.priority as TaskPriority) || "medium"
  );
  const [done, setDone] = useState(task.done);
  const [saving, setSaving] = useState(false);

  const groupedProjects = useMemo(
    () => groupProjectsWithSlices(projects),
    [projects]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          project_id: projectId || null,
          assignee: assignee.trim(),
          due_date: dueDate,
          priority,
          done,
        }),
      });
      if (res.ok) {
        onSaved();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (res.ok) {
        if (onDeleted) onDeleted();
        else onSaved();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[10vh] px-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="text-sm font-semibold">Edit Action Item</div>
          <button
            type="button"
            onClick={onClose}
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
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-muted)]">
                Project / Thin Slice
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
              >
                <option value="">No project</option>
                {groupedProjects.map(({ project, isSlice }) => (
                  <option key={project.id} value={project.id}>
                    {isSlice ? `\u00A0\u00A0↳ ${project.title}` : project.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-muted)]">
                Owner / Assignee
              </label>
              <select
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
              >
                <option value="">Unassigned</option>
                {stakeholders.map((s) => (
                  <option key={s.id} value={s.title}>
                    {s.title}
                  </option>
                ))}
                {assignee &&
                  !stakeholders.some(
                    (s) => s.title.toLowerCase() === assignee.toLowerCase()
                  ) && <option value={assignee}>{assignee}</option>}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-muted)]">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-muted)]">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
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
              checked={done}
              onChange={(e) => setDone(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
            Mark as completed
          </label>

          {task.source_entity_id && task.source_entity_title && (
            <div className="text-xs text-[var(--text-muted)] pt-1">
              Source:{" "}
              <Link
                href={`/entity/${task.source_entity_id}`}
                onClick={onClose}
                className="text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5"
              >
                {task.source_entity_title}
                <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t">
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
            >
              Delete Task
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-fg)] text-xs font-medium"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
