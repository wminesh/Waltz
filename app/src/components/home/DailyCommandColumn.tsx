"use client";
import { entityHref } from "@/lib/static-mode";

import React from "react";
import Link from "next/link";
import { StatusBadge } from "../EntityBadge";
import { cleanTaskTitle } from "@/lib/parser";
import {
  buildTeamsChatUrl,
  findStakeholderByName,
  resolveStakeholderTeamsInput,
} from "@/lib/teams";
import type { Entity, TaskItem } from "@/lib/types";
import {
  AlertOctagon,
  ArrowUpRight,
  CheckSquare,
  FolderKanban,
  GitCommitHorizontal,
  MessageSquare,
} from "lucide-react";

interface DailyCommandColumnProps {
  todayIso: string;
  sortedOpenTasks: TaskItem[];
  pendingDecisions: Entity[];
  blockedProjects: Entity[];
  meetingBlockers: Array<{
    meetingId: string;
    meetingTitle: string;
    blocker: string;
  }>;
  plannedAndNowProjects: Entity[];
  stakeholders: Entity[];
  entitiesById: Map<string, Entity>;
  onToggleTaskDone: (task: TaskItem) => Promise<void>;
}

export function DailyCommandColumn({
  todayIso,
  sortedOpenTasks,
  pendingDecisions,
  blockedProjects,
  meetingBlockers,
  plannedAndNowProjects,
  stakeholders,
  entitiesById,
  onToggleTaskDone,
}: DailyCommandColumnProps) {
  return (
    <div className="lg:col-span-7 space-y-5">
      {/* 1. Open Tasks */}
      <section className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b bg-[var(--bg-inset)]">
          <div className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            <CheckSquare className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>Open Tasks</span>
            <span className="tabular-nums text-[var(--text-secondary)]">
              ({sortedOpenTasks.length})
            </span>
          </div>
          <Link
            href="/tasks"
            className="text-[11px] font-medium text-[var(--accent-text)] hover:underline"
          >
            View board →
          </Link>
        </div>
        {sortedOpenTasks.length === 0 ? (
          <p className="p-4 text-xs text-[var(--text-muted)]">
            All tasks complete.
          </p>
        ) : (
          <div className="divide-y">
            {sortedOpenTasks.slice(0, 10).map((t) => {
              const displayTitle = cleanTaskTitle(t.title);
              const stk = findStakeholderByName(stakeholders, t.assignee);
              const teamsUrl = stk
                ? buildTeamsChatUrl(
                    resolveStakeholderTeamsInput(stk),
                    `Quick reminder on task: "${displayTitle}"${t.due_date ? ` (due ${t.due_date})` : ""}`
                  )
                : null;
              const isOverdue = Boolean(
                todayIso && t.due_date && t.due_date < todayIso
              );

              return (
                <div
                  key={t.id}
                  className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-[var(--bg-hover)]/40"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => void onToggleTaskDone(t)}
                      className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        {displayTitle}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px] text-[var(--text-muted)]">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            t.priority === "high"
                              ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              : t.priority === "medium"
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                : "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                          }`}
                        >
                          {t.priority}
                        </span>
                        {t.project_title && t.project_id && (
                          <Link
                            href={entityHref(t.project_id)}
                            className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            {t.project_title}
                          </Link>
                        )}
                        {t.assignee &&
                          (stk ? (
                            <Link
                              href={entityHref(stk.id)}
                              className="rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 px-1.5 py-0.5 hover:bg-rose-500/20 transition-colors"
                            >
                              {t.assignee}
                            </Link>
                          ) : (
                            <span className="rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 px-1.5 py-0.5">
                              {t.assignee}
                            </span>
                          ))}
                        {t.source_entity_id && t.source_entity_title && (
                          <Link
                            href={entityHref(t.source_entity_id)}
                            className="inline-flex items-center gap-0.5 hover:text-[var(--accent-text)] transition-colors"
                          >
                            From: {t.source_entity_title}
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        )}
                        {t.due_date && (
                          <span
                            className={`font-mono text-[10px] ${
                              isOverdue
                                ? "text-rose-600 dark:text-rose-400 font-semibold"
                                : ""
                            }`}
                          >
                            due {t.due_date}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  {teamsUrl && (
                    <a
                      href={teamsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Send Teams reminder to ${t.assignee}`}
                      className="inline-flex items-center gap-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 px-2 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300 shrink-0"
                    >
                      <MessageSquare className="w-3 h-3" />
                      Teams
                    </a>
                  )}
                </div>
              );
            })}
            {sortedOpenTasks.length > 10 && (
              <div className="px-4 py-2 text-xs text-center">
                <Link
                  href="/tasks"
                  className="text-[var(--accent-text)] hover:underline font-medium"
                >
                  +{sortedOpenTasks.length - 10} more open tasks →
                </Link>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Pending Decisions & Blockers */}
      <section className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b bg-[var(--bg-inset)]">
          <div className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            <GitCommitHorizontal className="w-3.5 h-3.5 text-[var(--status-warning)]" />
            <span>Pending Decisions &amp; Blockers</span>
            <span className="tabular-nums text-[var(--text-secondary)]">
              (
              {pendingDecisions.length +
                blockedProjects.length +
                meetingBlockers.length}
              )
            </span>
          </div>
          <Link
            href="/decisions"
            className="text-[11px] font-medium text-[var(--accent-text)] hover:underline"
          >
            Decisions log →
          </Link>
        </div>
        {pendingDecisions.length === 0 &&
        blockedProjects.length === 0 &&
        meetingBlockers.length === 0 ? (
          <p className="p-4 text-xs text-[var(--text-muted)]">
            No pending decisions or active blockers.
          </p>
        ) : (
          <div className="divide-y">
            {pendingDecisions.map((d) => {
              const reminderMsg = `Following up on decision: "${d.title}" (${d.status || "proposed"})`;
              const teamsTargets = (d.meta.stakeholders || [])
                .map((name) => {
                  const stk = findStakeholderByName(stakeholders, name);
                  const url = stk
                    ? buildTeamsChatUrl(
                        resolveStakeholderTeamsInput(stk),
                        reminderMsg
                      )
                    : null;
                  return url ? { name, url } : null;
                })
                .filter((x): x is { name: string; url: string } => Boolean(x));

              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--bg-hover)]/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={entityHref(d.id)}
                        className="text-xs font-medium text-[var(--text-primary)] hover:text-amber-600 dark:hover:text-amber-400 truncate"
                      >
                        {d.title}
                      </Link>
                      <StatusBadge status={d.status} />
                      {d.meta.projectId &&
                        entitiesById.get(d.meta.projectId) && (
                          <Link
                            href={entityHref(d.meta.projectId)}
                            className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 text-[10px] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                          >
                            {entitiesById.get(d.meta.projectId)?.title}
                          </Link>
                        )}
                    </div>
                    {d.meta.decision && (
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                        {d.meta.decision}
                      </p>
                    )}
                  </div>
                  {teamsTargets.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      {teamsTargets.slice(0, 2).map((t) => (
                        <a
                          key={t.name}
                          href={t.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 px-2 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                        >
                          <MessageSquare className="w-3 h-3" />
                          {t.name.split(" ")[0]}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {blockedProjects.map((p) => (
              <Link
                key={p.id}
                href={entityHref(p.id)}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--bg-hover)]/40"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertOctagon className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {p.title}
                  </span>
                </div>
                <StatusBadge status="blocked" />
              </Link>
            ))}

            {meetingBlockers.map((b, idx) => (
              <Link
                key={`${b.meetingId}-${idx}`}
                href={entityHref(b.meetingId)}
                className="flex items-start gap-2.5 px-4 py-2.5 hover:bg-[var(--bg-hover)]/40"
              >
                <AlertOctagon className="w-3.5 h-3.5 text-rose-500 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs text-[var(--text-primary)]">
                    {b.blocker}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    From meeting: {b.meetingTitle}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 3. Now & Planned Projects */}
      <section className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b bg-[var(--bg-inset)]">
          <div className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            <FolderKanban className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>Now &amp; Planned Projects</span>
            <span className="tabular-nums text-[var(--text-secondary)]">
              ({plannedAndNowProjects.length})
            </span>
          </div>
          <Link
            href="/roadmap"
            className="text-[11px] font-medium text-[var(--accent-text)] hover:underline"
          >
            Roadmap →
          </Link>
        </div>
        {plannedAndNowProjects.length === 0 ? (
          <p className="p-4 text-xs text-[var(--text-muted)]">
            No active or planned projects yet.
          </p>
        ) : (
          <div className="divide-y">
            {plannedAndNowProjects.map((p) => (
              <Link
                key={p.id}
                href={entityHref(p.id)}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--bg-hover)]/40"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {p.title}
                  </div>
                  {p.meta.summary && (
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      {p.meta.summary}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {p.horizon && (
                    <span className="rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase text-[var(--text-muted)]">
                      {p.horizon}
                    </span>
                  )}
                  <StatusBadge status={p.status} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
