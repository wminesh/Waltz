"use client";

import React from "react";
import Link from "next/link";
import { StatusBadge } from "../EntityBadge";
import { entityHref } from "@/lib/static-mode";
import { cleanTaskTitle } from "@/lib/parser";
import type { Entity, TaskItem } from "@/lib/types";
import {
  AlertOctagon,
  ArrowUpRight,
  CheckSquare,
  GitCommitHorizontal,
  Layers,
} from "lucide-react";

interface ProjectSummaryCardProps {
  project: Entity;
  slices: Entity[];
  openTasks: TaskItem[];
  overdueCount: number;
  pendingDecisionsCount: number;
  blockersCount: number;
  onToggleTaskDone: (task: TaskItem) => Promise<void>;
}

export function ProjectSummaryCard({
  project,
  slices,
  openTasks,
  overdueCount,
  pendingDecisionsCount,
  blockersCount,
  onToggleTaskDone,
}: ProjectSummaryCardProps) {
  const shippedSlices = slices.filter((s) => s.status === "shipped").length;
  const topTasks = openTasks.slice(0, 3);
  const remainingTasks = openTasks.length - topTasks.length;

  return (
    <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between overflow-hidden">
      {/* Header */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={entityHref(project.id)}
            className="text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline leading-snug inline-flex items-center gap-1 min-w-0"
          >
            <span className="truncate">{project.title}</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
          </Link>
          <div className="flex items-center gap-1 shrink-0">
            <StatusBadge status={project.status} />
            {project.horizon && (
              <span className="rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase text-[var(--text-muted)]">
                {project.horizon}
              </span>
            )}
            {project.quarter && (
              <span className="rounded bg-[var(--bg-inset)] px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                {project.quarter}
              </span>
            )}
          </div>
        </div>

        {project.meta.summary && (
          <p className="text-xs text-[var(--text-secondary)] line-clamp-1">
            {project.meta.summary}
          </p>
        )}

        {/* Metric Pills */}
        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono tabular-nums">
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
              openTasks.length > 0
                ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "bg-[var(--bg-inset)] text-[var(--text-muted)]"
            }`}
          >
            <CheckSquare className="w-3 h-3" />
            {openTasks.length} open
          </span>

          {overdueCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 font-medium text-rose-600 dark:text-rose-400">
              {overdueCount} overdue
            </span>
          )}

          {pendingDecisionsCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
              <GitCommitHorizontal className="w-3 h-3" />
              {pendingDecisionsCount}{" "}
              {pendingDecisionsCount === 1 ? "decision" : "decisions"}
            </span>
          )}

          {blockersCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-600 dark:text-rose-400">
              <AlertOctagon className="w-3 h-3" />
              {blockersCount} {blockersCount === 1 ? "blocker" : "blockers"}
            </span>
          )}

          {slices.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-inset)] px-1.5 py-0.5 text-[var(--text-secondary)]">
              <Layers className="w-3 h-3" />
              {shippedSlices}/{slices.length} slices
            </span>
          )}
        </div>
      </div>

      {/* Top Open Tasks */}
      <div className="border-t bg-[var(--bg-inset)]/40 divide-y">
        {topTasks.length === 0 ? (
          <p className="px-4 py-2.5 text-[11px] text-[var(--text-muted)]">
            No open tasks.
          </p>
        ) : (
          topTasks.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-2.5 px-4 py-2 hover:bg-[var(--bg-hover)]/40 transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={t.done}
                  aria-label={`Mark "${cleanTaskTitle(t.title)}" as done`}
                  onChange={() => void onToggleTaskDone(t)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="text-xs text-[var(--text-primary)] truncate">
                  {cleanTaskTitle(t.title)}
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-[var(--text-muted)]">
                {t.assignee && (
                  <span className="truncate max-w-[80px] text-[var(--text-secondary)]">
                    {t.assignee}
                  </span>
                )}
                {t.due_date && <span>{t.due_date}</span>}
              </span>
            </div>
          ))
        )}

        {remainingTasks > 0 && (
          <div className="px-4 py-1.5 text-[11px]">
            <Link
              href={entityHref(project.id)}
              className="text-[var(--accent-text)] hover:underline font-medium"
            >
              +{remainingTasks} more open{" "}
              {remainingTasks === 1 ? "task" : "tasks"} →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
