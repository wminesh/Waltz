"use client";

import React from "react";
import Link from "next/link";
import { entityHref } from "@/lib/static-mode";
import { cleanTaskTitle } from "@/lib/parser";
import type { Entity, TaskItem } from "@/lib/types";
import { ArrowUpRight, CheckSquare, Inbox } from "lucide-react";

interface UnlinkedInboxCardProps {
  unlinkedTasks: TaskItem[];
  unprocessedCaptures: Entity[];
  onToggleTaskDone: (task: TaskItem) => Promise<void>;
}

export function UnlinkedInboxCard({
  unlinkedTasks,
  unprocessedCaptures,
  onToggleTaskDone,
}: UnlinkedInboxCardProps) {
  if (unlinkedTasks.length === 0 && unprocessedCaptures.length === 0) {
    return null;
  }

  return (
    <aside
      aria-label="Unlinked tasks and inbox"
      className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b bg-[var(--bg-inset)] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.06em] font-medium text-[var(--text-primary)]">
            <Inbox className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>Unlinked &amp; Inbox</span>
          </div>
          <Link
            href="/tasks"
            className="text-[11px] font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5"
          >
            All tasks
            <ArrowUpRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-card)] border px-1.5 py-0.5 text-[var(--text-secondary)]">
            <CheckSquare className="w-3 h-3" />
            {unlinkedTasks.length} unlinked
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-card)] border px-1.5 py-0.5 text-[var(--text-secondary)]">
            <Inbox className="w-3 h-3" />
            {unprocessedCaptures.length} inbox
          </span>
        </div>
      </div>

      {unlinkedTasks.length > 0 && (
        <div className="divide-y">
          <div className="px-4 py-1.5 bg-[var(--bg-inset)]/50 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Unlinked Tasks
          </div>
          {unlinkedTasks.slice(0, 8).map((t) => (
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
              {t.due_date && (
                <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                  {t.due_date}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {unprocessedCaptures.length > 0 && (
        <div className="border-t divide-y">
          <div className="px-4 py-1.5 bg-[var(--bg-inset)]/50 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Inbox Captures
          </div>
          {unprocessedCaptures.slice(0, 6).map((c) => (
            <Link
              key={c.id}
              href={entityHref(c.id)}
              className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-[var(--bg-hover)]/40 transition-colors"
            >
              <span className="text-xs text-[var(--text-secondary)] truncate">
                {c.title}
              </span>
              <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </aside>
  );
}
