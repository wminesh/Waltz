"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/ThemeProvider";
import { QuickCaptureComposer } from "@/components/QuickCaptureComposer";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { WikiEditor } from "@/components/WikiEditor";
import { matchesProjectFilter } from "@/lib/project-filter";
import { MarkdownView } from "@/components/MarkdownView";
import { EntityTypeBadge, StatusBadge } from "@/components/EntityBadge";
import type { Entity, EntityType, TaskItem } from "@/lib/types";
import { cleanTaskTitle, toggleCheckboxLine } from "@/lib/parser";
import {
  CURRENT_USER_NAME,
  isEntityRelatedToUser,
  isTaskOnMyPlate,
} from "@/lib/user";
import {
  buildTeamsChatUrl,
  findStakeholderByName,
  resolveStakeholderTeamsInput,
} from "@/lib/teams";
import {
  AlertOctagon,
  Archive,
  ArrowRightLeft,
  ArrowUpRight,
  BellOff,
  Check,
  CheckSquare,
  Clock,
  Edit3,
  FolderKanban,
  GitCommitHorizontal,
  Home as HomeIcon,
  Inbox as InboxIcon,
  MessageSquare,
  Trash2,
} from "lucide-react";

type FilterTab = "unprocessed" | "all" | "archived";

export default function InboxPage() {
  const { refreshTick, triggerRefresh, showUndoToast } = useApp();
  const router = useRouter();
  const [captures, setCaptures] = useState<Entity[]>([]);
  const [allEntities, setAllEntities] = useState<Entity[]>([]);
  const [openTasks, setOpenTasks] = useState<TaskItem[]>([]);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [projectFilter, setProjectFilter] = useState("");
  const [tab, setTab] = useState<FilterTab>("unprocessed");
  const [tagFilter, setTagFilter] = useState<string>("");
  const [snoozedNudges, setSnoozedNudges] = useState<Record<string, number>>(
    () => {
      if (typeof window === "undefined") return {};
      try {
        const raw = localStorage.getItem("waltz_snoozed_nudges");
        return raw ? JSON.parse(raw) : {};
      } catch {
        return {};
      }
    }
  );

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");

  // Convert-to-decision project picker state
  const [decisionTargetId, setDecisionTargetId] = useState<string | null>(null);
  const [decisionProjectId, setDecisionProjectId] = useState("");
  const [convertMenuId, setConvertMenuId] = useState<string | null>(null);

  const tabCounts = useMemo(
    () => ({
      unprocessed: captures.filter((c) => c.status === "unprocessed").length,
      all: captures.length,
      archived: captures.filter((c) => c.status === "archived").length,
    }),
    [captures]
  );

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of captures) {
      for (const t of c.tags || []) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10);
  }, [captures]);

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
    const items: Array<{ meetingId: string; meetingTitle: string; blocker: string }> = [];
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
  }, [openTasks, scope, myEntityIds]);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    try {
      const [capRes, allRes, taskRes] = await Promise.all([
        fetch("/api/entities?type=capture", { signal }),
        fetch("/api/entities", { signal }),
        fetch("/api/tasks?done=false", { signal }),
      ]);
      if (signal?.aborted) return;
      if (capRes.ok) {
        const d = await capRes.json();
        setCaptures(d.entities || []);
      }
      if (allRes.ok) {
        const d = await allRes.json();
        setAllEntities(d.entities || []);
      }
      if (taskRes.ok) {
        const d = await taskRes.json();
        setOpenTasks(d.tasks || []);
      }
    } catch {
      // Ignore aborted or transient network errors during HMR/refresh
    }
  }, []);

  const handleToggleTaskDone = async (task: TaskItem) => {
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !task.done }),
      });
      if (res.ok) {
        triggerRefresh();
      }
    } catch {
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, refreshTick]);

  const entitiesByTitle = useMemo(() => {
    const m = new Map<string, Entity>();
    for (const e of allEntities) {
      m.set(e.title.toLowerCase(), e);
    }
    return m;
  }, [allEntities]);

  const handleStatusChange = async (id: string, status: string) => {
    await fetch(`/api/entities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    triggerRefresh();
  };

  const handleConvert = async (id: string, targetType: EntityType) => {
    if (targetType === "decision") {
      setDecisionTargetId(id);
      setDecisionProjectId(projects[0]?.id || "");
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

  const handleConfirmDecisionConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTargetId || !decisionProjectId) return;
    const res = await fetch(`/api/entities/${decisionTargetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "decision",
        status: "proposed",
        meta: { projectId: decisionProjectId },
      }),
    });
    if (res.ok) {
      const targetId = decisionTargetId;
      setDecisionTargetId(null);
      setDecisionProjectId("");
      triggerRefresh();
      router.push(`/entity/${targetId}`);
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

  const snoozeNudge = (nudgeKey: string) => {
    const until = Date.now() + 7 * 24 * 60 * 60 * 1000;
    const next = { ...snoozedNudges, [nudgeKey]: until };
    setSnoozedNudges(next);
    try {
      localStorage.setItem("waltz_snoozed_nudges", JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const attentionNudges = useMemo(() => {
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const items: Array<{
      key: string;
      kind: "stale_project" | "stale_capture" | "blocker";
      label: string;
      detail: string;
      href: string;
    }> = [];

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

    for (let i = 0; i < meetingBlockers.length; i++) {
      const mb = meetingBlockers[i];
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
  }, [projects, captures, meetingBlockers, snoozedNudges]);

  const handleSaveEdit = async (id: string) => {
    await fetch(`/api/entities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: editTitle, body: editBody }),
    });
    setEditingId(null);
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

  const visibleCaptures = captures.filter((c) => {
    if (tab === "unprocessed" && c.status !== "unprocessed") return false;
    if (tab === "archived" && c.status !== "archived") return false;
    if (tagFilter && !(c.tags || []).includes(tagFilter)) return false;
    return true;
  });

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
            {tabCounts.unprocessed > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-zinc-500/15 text-[var(--text-secondary)]">
                {tabCounts.unprocessed} inbox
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

      {/* Two-Zone Quick Capture Instrument Panel */}
      <QuickCaptureComposer
        variant="panel"
        projects={projects}
        source="inbox"
        captureRows={3}
        meetingRows={6}
      />

      {/* Proactive Needs Attention Strip */}
      {attentionNudges.length > 0 && (
        <section className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-600 dark:text-amber-400">
              <Clock className="w-3.5 h-3.5" />
              <span>Needs Attention ({attentionNudges.length})</span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              Stale projects (&gt;14d), aging inbox (&gt;7d) &amp; blockers
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {attentionNudges.slice(0, 6).map((nudge) => (
              <div
                key={nudge.key}
                className="inline-flex items-center gap-2 rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs shadow-[var(--shadow-sm)]"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    nudge.kind === "blocker"
                      ? "bg-rose-500"
                      : nudge.kind === "stale_project"
                        ? "bg-amber-500"
                        : "bg-sky-500"
                  }`}
                />
                <Link
                  href={nudge.href}
                  className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate max-w-[200px]"
                >
                  {nudge.label}
                </Link>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {nudge.detail}
                </span>
                <button
                  type="button"
                  onClick={() => snoozeNudge(nudge.key)}
                  title="Snooze for 7 days"
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <BellOff className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2-Column Daily Command Center */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Column: Waiting on Me & Planned */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Open Tasks (Waiting on Me / Delegated) */}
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
                  const isOverdue =
                    t.due_date &&
                    t.due_date < new Date().toISOString().slice(0, 10);

                  return (
                    <div
                      key={t.id}
                      className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-[var(--bg-hover)]/40"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={() => handleToggleTaskDone(t)}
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
                                href={`/entity/${t.project_id}`}
                                className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
                              >
                                {t.project_title}
                              </Link>
                            )}
                            {t.assignee &&
                              (stk ? (
                                <Link
                                  href={`/entity/${stk.id}`}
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
                                href={`/entity/${t.source_entity_id}`}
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
                            href={`/entity/${d.id}`}
                            className="text-xs font-medium text-[var(--text-primary)] hover:text-amber-600 dark:hover:text-amber-400 truncate"
                          >
                            {d.title}
                          </Link>
                          <StatusBadge status={d.status} />
                          {d.meta.projectId && entitiesById.get(d.meta.projectId) && (
                            <Link
                              href={`/entity/${d.meta.projectId}`}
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
                    href={`/entity/${p.id}`}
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
                    href={`/entity/${b.meetingId}`}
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
                    href={`/entity/${p.id}`}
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

        {/* Right Column: Inbox Triage */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
              <InboxIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              Inbox Triage
            </div>
            <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
              {(
                [
                  ["unprocessed", "Open", tabCounts.unprocessed],
                  ["all", "All", tabCounts.all],
                  ["archived", "Archived", tabCounts.archived],
                ] as Array<[FilterTab, string, number]>
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                    tab === key
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono tabular-nums text-[10px] text-[var(--text-muted)]">
                    {count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {tagCounts.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {tagCounts.map(([tag, count]) => {
                const selected = tagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(selected ? "" : tag)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-mono transition-colors ${
                      selected
                        ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                        : "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span>#{tag}</span>
                    <span className="tabular-nums text-[10px] text-[var(--text-muted)]">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {tagFilter && (
            <div>
              <button
                type="button"
                onClick={() => setTagFilter("")}
                className="inline-flex items-center gap-1 text-xs rounded border bg-[var(--status-info-soft)] text-[var(--status-info)] border-transparent px-2.5 py-1 hover:opacity-85 transition-opacity font-mono"
              >
                <span>#{tagFilter}</span>
                <span>×</span>
              </button>
            </div>
          )}

          {/* Stream Feed */}
          <div className="space-y-2.5">
        {visibleCaptures.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-[var(--bg-card)]/50 p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {tab === "unprocessed"
                ? "Inbox zero — all captures triaged"
                : "No captures in this view"}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Dump a quick note above with{" "}
              <kbd className="rounded border bg-[var(--bg-inset)] px-1 py-0.5 font-mono text-[10px]">
                [[entity]]
              </kbd>{" "}
              links, or{" "}
              <button
                type="button"
                onClick={() => setTab(tab === "all" ? "unprocessed" : "all")}
                className="text-[var(--accent-text)] hover:underline font-medium"
              >
                {tab === "all" ? "view unprocessed" : "view all stream"}
              </button>
              .
            </p>
          </div>
        ) : (
          visibleCaptures.map((item) => {
            const isEditing = editingId === item.id;
            const convertOpen = convertMenuId === item.id;
            return (
              <div
                key={item.id}
                className="group rounded-lg border bg-[var(--bg-card)] p-4 hover:border-[var(--border-strong)] transition-colors shadow-[var(--shadow-sm)]"
              >
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <EntityTypeBadge type={item.type} />
                    <StatusBadge status={item.status} />
                    <Link
                      href={`/entity/${item.id}`}
                      className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors truncate"
                    >
                      {item.title}
                    </Link>
                  </div>

                  {/* Quick Triage Actions */}
                  <div className="flex items-center gap-0.5 opacity-85 group-hover:opacity-100 shrink-0">
                    <button
                      type="button"
                      title="Edit inline"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditTitle(item.title);
                        setEditBody(item.body);
                      }}
                      className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <div
                      className="relative"
                      onMouseLeave={() => {
                        if (convertOpen) setConvertMenuId(null);
                      }}
                    >
                      <button
                        type="button"
                        title="Convert to Project / Meeting / Decision"
                        aria-expanded={convertOpen}
                        onClick={() =>
                          setConvertMenuId(convertOpen ? null : item.id)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        Convert
                      </button>
                      {convertOpen && (
                        <div className="absolute right-0 top-full pt-1 z-20 w-36">
                          <div className="rounded-md border bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-popover)]">
                            {(
                              [
                                ["project", "To Project"],
                                ["meeting", "To Meeting"],
                                ["decision", "To Decision"],
                                ["note", "To Note"],
                              ] as Array<[EntityType, string]>
                            ).map(([t, lbl]) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => {
                                  setConvertMenuId(null);
                                  handleConvert(item.id, t);
                                }}
                                className="w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {item.status !== "processed" && (
                      <button
                        type="button"
                        title="Mark processed"
                        onClick={() => handleStatusChange(item.id, "processed")}
                        className="p-1.5 rounded hover:bg-[var(--status-success-soft)] text-[var(--text-muted)] hover:text-[var(--status-success)] transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {item.status !== "archived" && (
                      <button
                        type="button"
                        title="Archive"
                        onClick={() => handleStatusChange(item.id, "archived")}
                        className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      title="Delete"
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 rounded hover:bg-[var(--status-danger-soft)] text-[var(--text-muted)] hover:text-[var(--status-danger)] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2 mt-2">
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm font-medium"
                    />
                    <WikiEditor
                      value={editBody}
                      onChange={setEditBody}
                      rows={4}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 text-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(item.id)}
                        className="px-3 py-1 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <MarkdownView
                    content={item.body}
                    entitiesByTitle={entitiesByTitle}
                    onTagClick={(tag) => setTagFilter(tag)}
                    onToggleCheckbox={(lineIdx, nextDone) =>
                      handleToggleCheckbox(item, lineIdx, nextDone)
                    }
                  />
                )}

                <div className="mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono tabular-nums text-[10px]">
                    Updated {new Date(item.updated_at).toLocaleString()}
                  </span>
                  <Link
                    href={`/entity/${item.id}`}
                    className="font-medium hover:text-[var(--accent-text)] transition-colors"
                  >
                    Open detail &amp; backlinks →
                  </Link>
                </div>
              </div>
            );
          })
        )}
          </div>
        </div>
      </div>

      {decisionTargetId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setDecisionTargetId(null)}
        >
          <form
            onSubmit={handleConfirmDecisionConvert}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border bg-[var(--bg-elevated)] p-4 space-y-3 shadow-[var(--shadow-popover)]"
          >
            <h2 className="text-sm font-semibold">
              Select Project for Decision
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Every decision must be associated with a project.
            </p>
            <select
              required
              value={decisionProjectId}
              onChange={(e) => setDecisionProjectId(e.target.value)}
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
                onClick={() => setDecisionTargetId(null)}
                className="px-3 py-1.5 text-xs rounded-md hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!decisionProjectId}
                className="px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Convert to Decision
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
