"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useModals, useWorkspace } from "@/components/ThemeProvider";
import { QuickCaptureComposer } from "@/components/QuickCaptureComposer";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { ModalShell } from "@/components/ModalShell";
import {
  AttentionNudgesStrip,
  type AttentionNudge,
} from "@/components/home/AttentionNudgesStrip";
import { DailyCommandColumn } from "@/components/home/DailyCommandColumn";
import { InboxTriageColumn } from "@/components/home/InboxTriageColumn";
import { matchesProjectFilter } from "@/lib/project-filter";
import { toggleCheckboxLine } from "@/lib/parser";
import {
  CURRENT_USER_NAME,
  isEntityRelatedToUser,
  isTaskOnMyPlate,
} from "@/lib/user";
import type { Entity, EntityType, TaskItem } from "@/lib/types";
import { Home as HomeIcon } from "lucide-react";

const SNOOZE_KEY = "waltz_snoozed_nudges";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function readSnoozedNudges(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function getSnoozeExpiryMs(): number {
  return Date.now() + SEVEN_DAYS_MS;
}

export default function InboxPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const { showUndoToast } = useModals();
  const router = useRouter();

  const [allEntities, setAllEntities] = useState<Entity[]>([]);
  const [openTasks, setOpenTasks] = useState<TaskItem[]>([]);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [projectFilter, setProjectFilter] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [snoozedNudges, setSnoozedNudges] = useState<Record<string, number>>(
    {}
  );

  // Convert-to-decision / Convert-to-meeting project picker modal
  const [convertTarget, setConvertTarget] = useState<{
    id: string;
    type: "decision" | "meeting";
  } | null>(null);
  const [convertProjectId, setConvertProjectId] = useState("");

  // Client-only clock & persisted snooze state (avoids SSR hydration mismatches and impure render Date.now())
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
      setSnoozedNudges(readSnoozedNudges());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities", { signal: controller.signal }),
      fetch("/api/tasks?done=false", { signal: controller.signal }),
    ])
      .then(async ([allRes, taskRes]) => {
        if (controller.signal.aborted) return;
        if (allRes.ok) {
          const d = await allRes.json();
          setAllEntities(d.entities || []);
        }
        if (taskRes.ok) {
          const d = await taskRes.json();
          setOpenTasks(d.tasks || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const captures = useMemo(
    () => allEntities.filter((e) => e.type === "capture"),
    [allEntities]
  );

  const projects = useMemo(
    () => allEntities.filter((e) => e.type === "project"),
    [allEntities]
  );

  const stakeholders = useMemo(
    () => allEntities.filter((e) => e.type === "stakeholder"),
    [allEntities]
  );

  const entitiesById = useMemo(
    () => new Map(allEntities.map((e) => [e.id, e])),
    [allEntities]
  );

  const entitiesByTitle = useMemo(() => {
    const m = new Map<string, Entity>();
    for (const e of allEntities) {
      m.set(e.title.toLowerCase(), e);
    }
    return m;
  }, [allEntities]);

  const unprocessedCount = useMemo(
    () => captures.filter((c) => c.status === "unprocessed").length,
    [captures]
  );

  const { myEntityIds, myProjectIds } = useMemo(() => {
    const eIds = new Set<string>();
    const pIds = new Set<string>();
    for (const e of allEntities) {
      if (isEntityRelatedToUser(e)) {
        eIds.add(e.id);
        if (e.type === "project") pIds.add(e.id);
        if (e.meta.projectId) pIds.add(e.meta.projectId);
      }
    }
    for (const t of openTasks) {
      if (isTaskOnMyPlate(t)) {
        if (t.project_id) pIds.add(t.project_id);
        if (t.source_entity_id) eIds.add(t.source_entity_id);
      }
    }
    return { myEntityIds: eIds, myProjectIds: pIds };
  }, [allEntities, openTasks]);

  const pendingDecisions = useMemo(
    () =>
      allEntities.filter(
        (e) =>
          e.type === "decision" &&
          (e.status === "proposed" || e.status === "revisited" || !e.status) &&
          (scope === "all" || isEntityRelatedToUser(e, myProjectIds)) &&
          matchesProjectFilter(e.meta.projectId, projectFilter, projects)
      ),
    [allEntities, scope, myProjectIds, projectFilter, projects]
  );

  const blockedProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.status === "blocked" &&
          (scope === "all" || isEntityRelatedToUser(p, myProjectIds)) &&
          (!projectFilter || matchesProjectFilter(p.id, projectFilter, projects))
      ),
    [projects, scope, myProjectIds, projectFilter]
  );

  const meetingBlockers = useMemo(() => {
    const items: Array<{
      meetingId: string;
      meetingTitle: string;
      blocker: string;
    }> = [];
    for (const e of allEntities) {
      if (e.type === "meeting" && e.meta.blockers?.length) {
        if (scope === "mine" && !isEntityRelatedToUser(e, myProjectIds)) {
          continue;
        }
        if (!matchesProjectFilter(e.meta.projectId, projectFilter, projects)) {
          continue;
        }
        for (const b of e.meta.blockers) {
          if (b.trim()) {
            items.push({
              meetingId: e.id,
              meetingTitle: e.title,
              blocker: b,
            });
          }
        }
      }
    }
    return items;
  }, [allEntities, scope, myProjectIds, projectFilter, projects]);

  const plannedAndNowProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          (p.horizon === "now" ||
            p.status === "in_progress" ||
            p.status === "planned") &&
          (scope === "all" || isEntityRelatedToUser(p, myProjectIds)) &&
          (!projectFilter || matchesProjectFilter(p.id, projectFilter, projects))
      ),
    [projects, scope, myProjectIds, projectFilter]
  );

  const sortedOpenTasks = useMemo(() => {
    const prioRank: Record<string, number> = { high: 0, medium: 1, low: 2 };
    const scoped = openTasks.filter(
      (t) =>
        (scope === "all" || isTaskOnMyPlate(t, myEntityIds)) &&
        matchesProjectFilter(t.project_id, projectFilter, projects)
    );
    return [...scoped].sort((a, b) => {
      if (a.due_date && b.due_date && a.due_date !== b.due_date) {
        return a.due_date.localeCompare(b.due_date);
      }
      if (a.due_date && !b.due_date) return -1;
      if (!a.due_date && b.due_date) return 1;
      return (prioRank[a.priority] ?? 1) - (prioRank[b.priority] ?? 1);
    });
  }, [openTasks, scope, myEntityIds, projectFilter, projects]);

  const attentionNudges = useMemo<AttentionNudge[]>(() => {
    if (nowMs === null) return [];
    const dayMs = 24 * 60 * 60 * 1000;
    const items: AttentionNudge[] = [];

    for (const p of projects) {
      if (p.status === "blocked") {
        items.push({
          key: `blocked-proj-${p.id}`,
          kind: "blocker",
          label: p.title,
          detail: "Blocked project",
          href: `/entity/${p.id}`,
        });
      } else if (p.status === "in_progress") {
        const ageDays = Math.floor(
          (nowMs - new Date(p.updated_at).getTime()) / dayMs
        );
        if (ageDays > 14) {
          items.push({
            key: `stale-proj-${p.id}`,
            kind: "stale_project",
            label: p.title,
            detail: `Stale (${ageDays}d since update)`,
            href: `/entity/${p.id}`,
          });
        }
      }
    }

    for (const c of captures) {
      if (c.status === "unprocessed") {
        const ageDays = Math.floor(
          (nowMs - new Date(c.created_at).getTime()) / dayMs
        );
        if (ageDays > 7) {
          items.push({
            key: `stale-cap-${c.id}`,
            kind: "stale_capture",
            label: c.title,
            detail: `Unprocessed (${ageDays}d old)`,
            href: `/entity/${c.id}`,
          });
        }
      }
    }

    for (const mb of meetingBlockers) {
      items.push({
        key: `mtg-blocker-${mb.meetingId}-${mb.blocker.slice(0, 24)}`,
        kind: "blocker",
        label: mb.blocker,
        detail: `Blocker · ${mb.meetingTitle}`,
        href: `/entity/${mb.meetingId}`,
      });
    }

    return items.filter((item) => {
      const snoozedUntil = snoozedNudges[item.key];
      return !snoozedUntil || snoozedUntil < nowMs;
    });
  }, [nowMs, projects, captures, meetingBlockers, snoozedNudges]);

  const todayIso = useMemo(
    () => (nowMs !== null ? new Date(nowMs).toISOString().slice(0, 10) : ""),
    [nowMs]
  );

  const snoozeNudge = (nudgeKey: string) => {
    const next = { ...snoozedNudges, [nudgeKey]: getSnoozeExpiryMs() };
    setSnoozedNudges(next);
    try {
      window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleToggleTaskDone = async (task: TaskItem) => {
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !task.done }),
      });
      if (res.ok) triggerRefresh();
    } catch {
      // ignore
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    await fetch(`/api/entities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    triggerRefresh();
  };

  const handleConvert = async (id: string, targetType: EntityType) => {
    if (targetType === "decision" || targetType === "meeting") {
      setConvertTarget({ id, type: targetType });
      setConvertProjectId(projects[0]?.id || "");
      return;
    }
    const defaultStatus = targetType === "project" ? "planned" : "";
    const res = await fetch(`/api/entities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: targetType, status: defaultStatus }),
    });
    if (res.ok) {
      triggerRefresh();
      router.push(`/entity/${id}`);
    }
  };

  const handleConfirmProjectConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget || !convertProjectId) return;
    const res = await fetch(`/api/entities/${convertTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: convertTarget.type,
        status: convertTarget.type === "decision" ? "proposed" : "",
        meta: { projectId: convertProjectId },
      }),
    });
    if (res.ok) {
      const targetId = convertTarget.id;
      setConvertTarget(null);
      setConvertProjectId("");
      triggerRefresh();
      router.push(`/entity/${targetId}`);
    }
  };

  const handleAddTaskFromCapture = async (capture: Entity) => {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: capture.title,
        source_entity_id: capture.id,
      }),
    });
    if (res.ok) {
      triggerRefresh();
    }
  };

  const handleConvertToTask = async (capture: Entity) => {
    const taskRes = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: capture.title,
      }),
    });
    if (!taskRes.ok) return;
    const delRes = await fetch(`/api/entities/${capture.id}`, {
      method: "DELETE",
    });
    if (delRes.ok) {
      triggerRefresh();
      showUndoToast(
        `Converted "${capture.title}" to task & moved to Trash`,
        async () => {
          await fetch("/api/trash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: capture.id, action: "restore" }),
          });
          triggerRefresh();
        }
      );
    }
  };

  const handleDelete = async (id: string) => {
    const target = captures.find((c) => c.id === id);
    const res = await fetch(`/api/entities/${id}`, { method: "DELETE" });
    if (res.ok) {
      triggerRefresh();
      showUndoToast(
        `Moved "${target?.title || "capture"}" to Trash`,
        async () => {
          await fetch("/api/trash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, action: "restore" }),
          });
          triggerRefresh();
        }
      );
    }
  };

  const handleSaveEdit = async (id: string, title: string, body: string) => {
    await fetch(`/api/entities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, body }),
    });
    triggerRefresh();
  };

  const handleToggleCheckbox = async (
    entity: Entity,
    lineIndex: number,
    nextDone: boolean
  ) => {
    const nextBody = toggleCheckboxLine(entity.body, lineIndex, nextDone);
    await fetch(`/api/entities/${entity.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: nextBody }),
    });
    triggerRefresh();
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <HomeIcon className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Home
            </h1>
            {sortedOpenTasks.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)]">
                {sortedOpenTasks.length} tasks
              </span>
            )}
            {unprocessedCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-zinc-500/15 text-[var(--text-secondary)]">
                {unprocessedCount} inbox
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {scope === "mine"
              ? `Focused on ${CURRENT_USER_NAME} — linked tasks, decisions, blockers, and projects.`
              : "All workspace open tasks, pending decisions, blockers, planned projects, and inbox triage."}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ProjectFilterSelect
            projects={projects}
            value={projectFilter}
            onChange={setProjectFilter}
          />
          <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
            <button
              type="button"
              onClick={() => setScope("mine")}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                scope === "mine"
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              My Focus
            </button>
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                scope === "all"
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              All Workspace
            </button>
          </div>
        </div>
      </div>

      {/* Quick Capture Panel */}
      <QuickCaptureComposer
        variant="panel"
        projects={projects}
        source="inbox"
        captureRows={3}
        meetingRows={6}
      />

      {/* Proactive Needs Attention Strip */}
      <AttentionNudgesStrip nudges={attentionNudges} onSnooze={snoozeNudge} />

      {/* 2-Column Daily Command Center */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <DailyCommandColumn
          todayIso={todayIso}
          sortedOpenTasks={sortedOpenTasks}
          pendingDecisions={pendingDecisions}
          blockedProjects={blockedProjects}
          meetingBlockers={meetingBlockers}
          plannedAndNowProjects={plannedAndNowProjects}
          stakeholders={stakeholders}
          entitiesById={entitiesById}
          onToggleTaskDone={handleToggleTaskDone}
        />

        <InboxTriageColumn
          captures={captures}
          entitiesByTitle={entitiesByTitle}
          onStatusChange={handleStatusChange}
          onConvert={handleConvert}
          onAddTask={handleAddTaskFromCapture}
          onConvertToTask={handleConvertToTask}
          onDelete={handleDelete}
          onSaveEdit={handleSaveEdit}
          onToggleCheckbox={handleToggleCheckbox}
        />
      </div>

      {convertTarget && (
        <ModalShell
          title={
            convertTarget.type === "decision"
              ? "Select Project for Decision"
              : "Select Project for Meeting"
          }
          onClose={() => setConvertTarget(null)}
          maxWidthClass="max-w-md"
        >
          <form
            onSubmit={handleConfirmProjectConvert}
            className="p-4 space-y-3"
          >
            <p className="text-xs text-[var(--text-muted)]">
              Every {convertTarget.type} must be associated with a project.
            </p>
            <select
              required
              value={convertProjectId}
              onChange={(e) => setConvertProjectId(e.target.value)}
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            >
              <option value="">Select a Project...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            {projects.length === 0 && (
              <p className="text-xs text-[var(--status-warning)]">
                No projects exist yet.{" "}
                <Link href="/projects" className="underline font-medium">
                  Create a project
                </Link>{" "}
                first.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="px-3 py-1.5 text-xs rounded-md hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!convertProjectId}
                className="px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Convert to{" "}
                {convertTarget.type === "decision" ? "Decision" : "Meeting"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
