"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "../EntityBadge";
import { WikiEditor } from "../WikiEditor";
import { MarkdownView } from "../MarkdownView";
import { BacklinksPanel } from "../BacklinksPanel";
import { RelatedContextPanel } from "../RelatedContextPanel";
import { AssigneeSelect } from "../AssigneeSelect";
import { TaskContextMenu } from "../TaskContextMenu";
import { QuarterSelect } from "../QuarterSelect";
import { ProjectUpdatesSection } from "./ProjectUpdatesSection";
import { cleanTaskTitle } from "@/lib/parser";
import { getRollingQuarters } from "@/lib/quarters";
import type {
  Entity,
  EntityLink,
  ProjectHorizon,
  ProjectUpdateEntry,
  RelatedContextItem,
  TaskItem,
} from "@/lib/types";
import { Edit3, Plus } from "lucide-react";

type ProjectSection =
  | "overview"
  | "updates"
  | "slices"
  | "tasks"
  | "decisions"
  | "meetings"
  | "backlinks";

const PROJECT_SECTIONS: ProjectSection[] = [
  "overview",
  "updates",
  "slices",
  "tasks",
  "decisions",
  "meetings",
  "backlinks",
];

interface ProjectDetailViewProps {
  entity: Entity;
  editing: boolean;
  body: string;
  horizon: ProjectHorizon;
  quarter: string;
  tasks: TaskItem[];
  projectSlices: Entity[];
  projects?: Entity[];
  stakeholders: Entity[];
  allMeetings?: Entity[];
  backlinks: EntityLink[];
  linkedDecisions: EntityLink[];
  linkedMeetings: EntityLink[];
  relatedContext: RelatedContextItem[];
  entitiesByTitle: Map<string, Entity>;
  onChangeBody: (next: string) => void;
  onToggleCheckbox: (lineIdx: number, nextDone: boolean) => Promise<void>;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onEditTask: (task: TaskItem) => void;
  onRefresh: () => void;
  onPatchMetaRaw: (patch: Record<string, unknown>) => Promise<void>;
}

export function ProjectDetailView({
  entity,
  editing,
  body,
  horizon,
  quarter,
  tasks,
  projectSlices,
  projects = [],
  stakeholders,
  allMeetings = [],
  backlinks,
  linkedDecisions,
  linkedMeetings,
  relatedContext,
  entitiesByTitle,
  onChangeBody,
  onToggleCheckbox,
  onToggleTask,
  onEditTask,
  onRefresh,
  onPatchMetaRaw,
}: ProjectDetailViewProps) {
  const [activeSection, setActiveSection] =
    useState<ProjectSection>("overview");
  const [addingSlice, setAddingSlice] = useState(false);
  const [sliceTitle, setSliceTitle] = useState("");
  const [sliceSummary, setSliceSummary] = useState("");
  const [sliceHorizon, setSliceHorizon] = useState<ProjectHorizon>("now");
  const [sliceQuarter, setSliceQuarter] = useState(
    () => getRollingQuarters(new Date(), 1)[0]
  );
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [linkingMeeting, setLinkingMeeting] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    task: TaskItem;
    position: { x: number; y: number };
  } | null>(null);

  // Pure boolean scroll-lock ref cleared via timeout (avoids Date.now() purity error)
  const scrollLockedRef = useRef(false);
  const scrollLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (scrollLockTimerRef.current) clearTimeout(scrollLockTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const elements = PROJECT_SECTIONS.map((s) =>
      document.getElementById(`project-section-${s}`)
    ).filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const visibleRatios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const sec = entry.target.getAttribute("data-section");
          if (sec) {
            visibleRatios.set(
              sec,
              entry.isIntersecting ? entry.intersectionRatio : 0
            );
          }
        }
        if (scrollLockedRef.current) return;
        for (const sec of PROJECT_SECTIONS) {
          if ((visibleRatios.get(sec) || 0) > 0) {
            setActiveSection(sec);
            break;
          }
        }
      },
      { rootMargin: "-80px 0px -55% 0px", threshold: [0, 0.25, 0.5] }
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [entity.id]);

  const scrollToSection = (section: ProjectSection) => {
    scrollLockedRef.current = true;
    if (scrollLockTimerRef.current) clearTimeout(scrollLockTimerRef.current);
    scrollLockTimerRef.current = setTimeout(() => {
      scrollLockedRef.current = false;
    }, 600);
    setActiveSection(section);
    document
      .getElementById(`project-section-${section}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleCreateSlice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sliceTitle.trim()) return;
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "project",
        title: sliceTitle.trim(),
        status: "planned",
        horizon: sliceHorizon,
        quarter: sliceQuarter,
        meta: {
          parentProjectId: entity.id,
          summary: sliceSummary.trim(),
        },
        body: sliceSummary.trim() ? `## Summary\n${sliceSummary.trim()}\n` : "",
      }),
    });
    if (res.ok) {
      setSliceTitle("");
      setSliceSummary("");
      setAddingSlice(false);
      onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <nav
        aria-label="Project sections"
        className="sticky top-0 z-10 -mx-1 px-1 py-2 bg-[var(--bg-app)]/90 backdrop-blur"
      >
        <div className="inline-flex flex-wrap rounded-md border bg-[var(--bg-inset)] p-0.5">
          {(
            [
              ["overview", "Overview & Notes"],
              ["updates", `Updates (${entity.meta.updates?.length || 0})`],
              ["slices", `Slices (${projectSlices.length})`],
              ["tasks", `Tasks (${tasks.length})`],
              ["decisions", `Decisions (${linkedDecisions.length})`],
              ["meetings", `Meetings (${linkedMeetings.length})`],
              ["backlinks", `Backlinks (${backlinks.length})`],
            ] as Array<[ProjectSection, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => scrollToSection(k)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                activeSection === k
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </nav>

      {/* 1. Overview & Notes */}
      <section
        id="project-section-overview"
        data-section="overview"
        className="scroll-mt-14 space-y-2"
      >
        <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
          Overview &amp; Notes
        </h2>
        <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-5">
          {editing ? (
            <WikiEditor value={body} onChange={onChangeBody} rows={12} />
          ) : (
            <MarkdownView
              content={entity.body}
              entitiesByTitle={entitiesByTitle}
              onToggleCheckbox={onToggleCheckbox}
            />
          )}
        </div>
      </section>

      {/* 2. Updates & Movements */}
      <ProjectUpdatesSection
        entity={entity}
        projects={projects}
        entitiesByTitle={entitiesByTitle}
        onSaveUpdates={async (nextUpdates: ProjectUpdateEntry[]) => {
          await onPatchMetaRaw({ updates: nextUpdates });
        }}
      />

      {/* 3. Thin Slices */}
      <section
        id="project-section-slices"
        data-section="slices"
        className="scroll-mt-14 space-y-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Slices ({projectSlices.length})
            {projectSlices.length > 0 &&
              ` · ${projectSlices.filter((s) => s.status === "shipped").length} shipped`}
          </h2>
          <button
            type="button"
            onClick={() => {
              setSliceHorizon((horizon || "now") as ProjectHorizon);
              setSliceQuarter(quarter || getRollingQuarters(new Date(), 1)[0]);
              setAddingSlice((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="w-3 h-3" />
            Add Slice
          </button>
        </div>

        {addingSlice && (
          <form
            onSubmit={handleCreateSlice}
            className="rounded-lg border bg-[var(--bg-card)] p-3 space-y-2 shadow-[var(--shadow-sm)]"
          >
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                autoFocus
                required
                value={sliceTitle}
                onChange={(e) => setSliceTitle(e.target.value)}
                placeholder="Slice name (e.g. Phase 1: MVP checklist)..."
                className="sm:col-span-2 rounded-md border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              />
              <select
                value={sliceHorizon}
                onChange={(e) =>
                  setSliceHorizon(e.target.value as ProjectHorizon)
                }
                className="rounded-md border bg-[var(--bg-app)] px-2 py-1.5 text-xs"
              >
                <option value="now">Now</option>
                <option value="next">Next</option>
                <option value="later">Later</option>
              </select>
              <QuarterSelect
                value={sliceQuarter}
                onChange={setSliceQuarter}
                className="rounded-md border bg-[var(--bg-app)] px-2 py-1.5 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                value={sliceSummary}
                onChange={(e) => setSliceSummary(e.target.value)}
                placeholder="Thin slice scope / deliverable (optional)..."
                className="flex-1 rounded-md border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => setAddingSlice(false)}
                className="px-2.5 py-1.5 text-xs rounded-md hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)]"
              >
                Save Slice
              </button>
            </div>
          </form>
        )}

        <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] divide-y">
          {projectSlices.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No slices yet. Break this project into thinner, shippable slices.
            </p>
          ) : (
            projectSlices.map((sl) => (
              <Link
                key={sl.id}
                href={entityHref(sl.id)}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]/40 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    ↳ {sl.title}
                  </div>
                  {sl.meta.summary && (
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      {sl.meta.summary}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {sl.horizon && (
                    <span className="rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase text-[var(--text-muted)]">
                      {sl.horizon}
                    </span>
                  )}
                  {sl.quarter && (
                    <span className="rounded bg-[var(--bg-inset)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)]">
                      {sl.quarter}
                    </span>
                  )}
                  <StatusBadge status={sl.status} />
                </div>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* 3. Tasks */}
      <section
        id="project-section-tasks"
        data-section="tasks"
        className="scroll-mt-14 space-y-2"
      >
        <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
          Tasks ({tasks.length})
        </h2>
        <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] divide-y">
          {tasks.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No tasks linked to this project yet.
            </p>
          ) : (
            tasks.map((t) => {
              const isOverdue = Boolean(!t.done && t.due_date && t.due_date < todayIso);
              return (
              <div
                key={t.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    task: t,
                    position: { x: e.clientX, y: e.clientY },
                  });
                }}
                className={`flex items-center justify-between gap-3 px-4 py-3 ${
                  isOverdue ? "bg-rose-500/[0.04]" : ""
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={() => void onToggleTask(t)}
                    className="h-4 w-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onEditTask(t)}
                      className={`text-left text-sm hover:text-[var(--accent-text)] hover:underline truncate ${
                        t.done
                          ? "line-through text-[var(--text-muted)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {cleanTaskTitle(t.title)}
                    </button>
                    {t.source_entity_id &&
                      t.source_entity_id !== entity.id &&
                      t.source_entity_title && (
                        <Link
                          href={entityHref(t.source_entity_id)}
                          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:underline truncate"
                          title={`Open source: ${t.source_entity_title}`}
                        >
                          from {t.source_entity_title}
                        </Link>
                      )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {t.due_date && (
                    <span
                      className={`text-[11px] font-mono ${
                        isOverdue
                          ? "rounded bg-rose-500/15 px-1.5 py-0.5 font-medium text-rose-600 dark:text-rose-400"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {isOverdue ? `Overdue · ${t.due_date}` : t.due_date}
                    </span>
                  )}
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
                    className="rounded border bg-[var(--bg-app)] px-2 py-0.5 text-xs text-rose-600 dark:text-rose-400 shrink-0"
                  />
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
              );
            })
          )}
        </div>
        <TaskContextMenu
          task={contextMenu?.task || null}
          position={contextMenu?.position || null}
          projects={projects}
          stakeholders={stakeholders}
          onClose={() => setContextMenu(null)}
          onEdit={(task) => onEditTask(task)}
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

      {/* 4. Decisions */}
      <section
        id="project-section-decisions"
        data-section="decisions"
        className="scroll-mt-14 space-y-2"
      >
        <BacklinksPanel
          title="Decisions"
          backlinks={linkedDecisions}
          emptyMessage="No decisions linked to this project yet."
        />
      </section>

      {/* 5. Meetings */}
      <section
        id="project-section-meetings"
        data-section="meetings"
        className="scroll-mt-14 space-y-2"
      >
        {(() => {
          const linkableMeetings = allMeetings.filter(
            (m) => m.meta.projectId !== entity.id
          );
          if (linkableMeetings.length === 0) return null;
          return (
            <div className="flex items-center justify-end">
              <select
                value=""
                disabled={linkingMeeting}
                aria-label="Link existing meeting to this project"
                onChange={async (e) => {
                  const meetingId = e.target.value;
                  if (!meetingId) return;
                  setLinkingMeeting(true);
                  try {
                    const res = await fetch(`/api/entities/${meetingId}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ meta: { projectId: entity.id } }),
                    });
                    if (res.ok) onRefresh();
                  } finally {
                    setLinkingMeeting(false);
                  }
                }}
                className="rounded-md border bg-[var(--bg-card)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
              >
                <option value="">+ Link existing meeting...</option>
                {linkableMeetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                    {m.meta.date ? ` (${m.meta.date})` : ""}
                  </option>
                ))}
              </select>
            </div>
          );
        })()}
        <BacklinksPanel
          title="Meetings"
          backlinks={linkedMeetings}
          emptyMessage="No meetings linked to this project yet."
        />
      </section>

      {/* 6. Backlinks & Related Context */}
      <section
        id="project-section-backlinks"
        data-section="backlinks"
        className="scroll-mt-14 space-y-2"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <BacklinksPanel backlinks={backlinks} />
          <RelatedContextPanel items={relatedContext} />
        </div>
      </section>
    </div>
  );
}
