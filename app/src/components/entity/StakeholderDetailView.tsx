"use client";
import { entityHref } from "@/lib/static-mode";

import React from "react";
import Link from "next/link";
import { WikiEditor } from "../WikiEditor";
import { MarkdownView } from "../MarkdownView";
import { BacklinksPanel } from "../BacklinksPanel";
import { RelatedContextPanel } from "../RelatedContextPanel";
import { cleanTaskTitle } from "@/lib/parser";
import { buildTeamsChatUrl, resolveStakeholderTeamsInput } from "@/lib/teams";
import type {
  Entity,
  EntityLink,
  RelatedContextItem,
  TaskItem,
} from "@/lib/types";
import { Edit3, MessageSquare } from "lucide-react";

interface StakeholderDetailViewProps {
  entity: Entity;
  editing: boolean;
  body: string;
  tasks: TaskItem[];
  linkedMeetings: EntityLink[];
  linkedDecisions: EntityLink[];
  linkedProjects: EntityLink[];
  otherMentions: EntityLink[];
  relatedContext: RelatedContextItem[];
  entitiesByTitle: Map<string, Entity>;
  onStartEditing: () => void;
  onChangeBody: (next: string) => void;
  onToggleCheckbox: (lineIdx: number, nextDone: boolean) => Promise<void>;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onEditTask: (task: TaskItem) => void;
}

export function StakeholderDetailView({
  entity,
  editing,
  body,
  tasks,
  linkedMeetings,
  linkedDecisions,
  linkedProjects,
  otherMentions,
  relatedContext,
  entitiesByTitle,
  onStartEditing,
  onChangeBody,
  onToggleCheckbox,
  onToggleTask,
  onEditTask,
}: StakeholderDetailViewProps) {
  const teamsTarget = resolveStakeholderTeamsInput(entity);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-5">
        {editing && (
          <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-5 space-y-2">
            <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Notes
            </h2>
            <WikiEditor value={body} onChange={onChangeBody} rows={10} />
          </div>
        )}

        {/* Assigned Tasks */}
        <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b bg-[var(--bg-inset)]">
            <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Assigned Tasks ({tasks.filter((t) => !t.done).length} open ·{" "}
              {tasks.length} total)
            </h2>
            <Link
              href="/tasks"
              className="text-[11px] text-[var(--accent-text)] hover:underline"
            >
              View all tasks
            </Link>
          </div>
          {tasks.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No tasks assigned to {entity.title} yet.
            </p>
          ) : (
            <div className="divide-y">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]/40 transition-colors"
                >
                  <label className="flex items-start gap-2.5 min-w-0 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => void onToggleTask(t)}
                      className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div
                        className={`text-sm ${
                          t.done
                            ? "line-through text-[var(--text-muted)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {cleanTaskTitle(t.title)}
                      </div>
                      {(t.project_title || t.source_entity_title) && (
                        <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-[var(--text-muted)]">
                          {t.project_title && t.project_id && (
                            <Link
                              href={entityHref(t.project_id)}
                              className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            >
                              {t.project_title}
                            </Link>
                          )}
                          {t.source_entity_id && t.source_entity_title && (
                            <Link
                              href={entityHref(t.source_entity_id)}
                              className="hover:text-[var(--accent-text)]"
                            >
                              From: {t.source_entity_title}
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </label>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-[var(--text-muted)]">
                    {t.due_date && <span>Due {t.due_date}</span>}
                    <span className="rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5 capitalize">
                      {t.priority}
                    </span>
                    {!t.done && teamsTarget && (() => {
                      const duePart = t.due_date ? ` (due ${t.due_date})` : "";
                      const taskTeamsUrl = buildTeamsChatUrl(
                        teamsTarget,
                        `Quick reminder on task: "${cleanTaskTitle(t.title)}"${duePart}`
                      );
                      return taskTeamsUrl ? (
                        <a
                          href={taskTeamsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Send Teams reminder to ${entity.title}`}
                          className="inline-flex items-center gap-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                        >
                          <MessageSquare className="w-3 h-3" />
                          Teams
                        </a>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      onClick={() => onEditTask(t)}
                      title="Edit task (date, owner, priority)"
                      className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <BacklinksPanel
          title="Meetings"
          backlinks={linkedMeetings}
          emptyMessage="No meetings linked to this stakeholder yet."
        />

        <BacklinksPanel
          title="Decisions"
          backlinks={linkedDecisions}
          emptyMessage="No decisions linked to this stakeholder yet."
        />

        <BacklinksPanel
          title="Projects"
          backlinks={linkedProjects}
          emptyMessage="No projects linked to this stakeholder yet."
        />

        {!editing && (
          <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Notes
              </h2>
              {!entity.body.trim() && (
                <button
                  type="button"
                  onClick={onStartEditing}
                  className="text-xs text-[var(--accent-text)] hover:underline"
                >
                  Add notes
                </button>
              )}
            </div>
            <MarkdownView
              content={entity.body}
              entitiesByTitle={entitiesByTitle}
              onToggleCheckbox={onToggleCheckbox}
            />
          </div>
        )}
      </div>

      {/* Right Sidebar */}
      <div className="space-y-4">
        <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-4 space-y-3">
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Stakeholder Context
          </h3>
          {(entity.meta.role || entity.meta.team) && (
            <div className="space-y-1 text-xs text-[var(--text-secondary)] pb-2 border-b">
              {entity.meta.role && (
                <div>
                  <span className="text-[var(--text-muted)]">Role: </span>
                  {entity.meta.role}
                </div>
              )}
              {entity.meta.team && (
                <div>
                  <span className="text-[var(--text-muted)]">Team: </span>
                  {entity.meta.team}
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-xs text-[var(--text-secondary)]">
            <div>Open Tasks: {tasks.filter((t) => !t.done).length}</div>
            <div>Meetings: {linkedMeetings.length}</div>
            <div>Decisions: {linkedDecisions.length}</div>
            <div>Projects: {linkedProjects.length}</div>
            <div>Mentions: {otherMentions.length}</div>
          </div>
        </div>

        <BacklinksPanel
          title="Other Mentions"
          backlinks={otherMentions}
          emptyMessage="No other notes or captures mention this stakeholder yet."
        />

        <RelatedContextPanel
          items={relatedContext}
          onInsertLink={
            editing
              ? (linkTitle) =>
                  onChangeBody(
                    `${body.trimEnd()}\n- [[${linkTitle}]]`.trimStart()
                  )
              : undefined
          }
        />
      </div>
    </div>
  );
}
