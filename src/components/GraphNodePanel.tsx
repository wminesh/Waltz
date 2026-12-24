"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/ThemeProvider";
import { EntityTypeBadge } from "@/components/EntityBadge";
import { MarkdownView } from "@/components/MarkdownView";
import { BriefingDrawer } from "@/components/BriefingDrawer";
import { cleanTaskTitle } from "@/lib/parser";
import type { Entity, EntityLink, GraphNode, TaskItem } from "@/lib/types";
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  FileText,
  GitBranch,
  User,
  X,
} from "lucide-react";

interface EntityDetailResponse {
  entity: Entity;
  backlinks: EntityLink[];
  outgoingLinks: EntityLink[];
  tasks: TaskItem[];
}

interface GraphNodePanelProps {
  node: GraphNode;
  visibleNodeIds: Set<string>;
  allProjects: Array<{ id: string; title: string }>;
  triageBusy: boolean;
  focusMode?: "off" | "1hop" | "2hop";
  onChangeFocusMode?: (mode: "off" | "1hop" | "2hop") => void;
  activeTag?: string;
  onSelectTag?: (tag: string) => void;
  onClose: () => void;
  onSelectNodeId: (id: string) => void;
  onLinkProject: (entityId: string, projectId: string) => void;
  onQuickStatus: (entityId: string, status: string) => void;
}

export function GraphNodePanel({
  node,
  visibleNodeIds,
  allProjects,
  triageBusy,
  focusMode = "off",
  onChangeFocusMode,
  activeTag,
  onSelectTag,
  onClose,
  onSelectNodeId,
  onLinkProject,
  onQuickStatus,
}: GraphNodePanelProps) {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const [detail, setDetail] = useState<EntityDetailResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(false);

  const requestKey = `${node.id}:${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/entities/${node.id}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: EntityDetailResponse | null) => {
        if (!controller.signal.aborted) {
          if (data) setDetail(data);
          setLoadedKey(requestKey);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoadedKey(requestKey);
        }
      });
    return () => controller.abort();
  }, [node.id, requestKey]);

  const handleToggleTask = async (task: TaskItem) => {
    setTogglingTaskId(task.id);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !task.done }),
      });
      if (res.ok) {
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                tasks: prev.tasks.map((t) =>
                  t.id === task.id ? { ...t, done: !t.done } : t
                ),
              }
            : prev
        );
        triggerRefresh();
      }
    } finally {
      setTogglingTaskId(null);
    }
  };

  const entitiesByTitle = useMemo(() => {
    const map = new Map<string, Entity>();
    if (detail) {
      map.set(detail.entity.title.toLowerCase(), detail.entity);
      for (const b of detail.backlinks) {
        if (b.source_title && b.source_id) {
          map.set(b.source_title.toLowerCase(), {
            id: b.source_id,
            title: b.source_title,
          } as Entity);
        }
      }
      for (const o of detail.outgoingLinks) {
        if (o.target_title && o.target_id) {
          map.set(o.target_title.toLowerCase(), {
            id: o.target_id,
            title: o.target_title,
          } as Entity);
        }
      }
    }
    return map;
  }, [detail]);

  const entity = detail?.entity;
  const meta = entity?.meta;
  const isProjectLinkable =
    node.type === "meeting" ||
    node.type === "decision" ||
    node.type === "capture" ||
    node.type === "note";
  const showCaptureTriage =
    node.type === "capture" &&
    (node.degree <= 1 || node.status === "unprocessed");

  return (
    <aside
      aria-label="Selected node context"
      className="w-[300px] shrink-0 rounded-xl border bg-[var(--bg-card)] flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="p-3.5 border-b space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <EntityTypeBadge type={node.type} />
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-muted)]">
              {node.degree} links
              {node.openTaskCount > 0 && ` · ${node.openTaskCount} open`}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close context panel"
              title="Close (Esc)"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <h2 className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
          {node.title}
        </h2>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Link
            href={`/entity/${node.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Open {node.type}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
          <div className="flex items-center gap-1.5">
            {onChangeFocusMode && (
              <div className="inline-flex items-center rounded-md border bg-[var(--bg-inset)] p-0.5 text-[10px]">
                {(["off", "1hop", "2hop"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeFocusMode(m)}
                    className={`px-1.5 py-0.5 rounded font-medium transition-colors ${
                      focusMode === m
                        ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {m === "off" ? "All" : m}
                  </button>
                ))}
              </div>
            )}
            {(node.type === "meeting" ||
              node.type === "stakeholder" ||
              node.type === "project") && (
              <button
                type="button"
                onClick={() => setBriefingOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border bg-[var(--bg-card)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <FileText className="w-3 h-3 text-indigo-500" />
                Briefing
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Key Metadata */}
        <div className="space-y-2">
          {(node.status || node.horizon || meta?.date || meta?.owner || meta?.role) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              {node.status && (
                <span className="rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5 capitalize text-[var(--text-secondary)]">
                  {node.status.replace(/_/g, " ")}
                </span>
              )}
              {node.horizon && (
                <span className="rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 px-1.5 py-0.5 uppercase">
                  {node.horizon}
                </span>
              )}
              {meta?.date && (
                <span className="inline-flex items-center gap-1 rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5">
                  <Calendar className="w-3 h-3" />
                  {meta.date}
                </span>
              )}
              {(meta?.owner || meta?.role) && (
                <span className="inline-flex items-center gap-1 rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5">
                  <User className="w-3 h-3" />
                  {meta.owner || meta.role}
                </span>
              )}
            </div>
          )}

          {meta?.attendees && meta.attendees.length > 0 && (
            <div className="text-[11px] text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text-secondary)]">
                Attendees:{" "}
              </span>
              {meta.attendees.join(", ")}
            </div>
          )}

          {node.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {node.tags.map((t) => {
                const isActive = activeTag === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onSelectTag?.(t)}
                    title={
                      isActive ? `Clear #${t} filter` : `Filter graph by #${t}`
                    }
                    className={`rounded-full px-2 py-0.5 text-[10px] transition-colors ${
                      isActive
                        ? "bg-sky-600 text-white font-medium"
                        : "bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20"
                    }`}
                  >
                    #{t}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Project Link (always available for meetings, decisions, captures, notes) */}
        {isProjectLinkable && allProjects.length > 0 && (
          <div className="pt-3 border-t space-y-1.5">
            <label
              htmlFor={`graph-project-link-${node.id}`}
              className="block text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
            >
              Linked Project
            </label>
            <select
              id={`graph-project-link-${node.id}`}
              value={meta?.projectId || ""}
              disabled={triageBusy || !entity}
              onChange={(e) => {
                onLinkProject(node.id, e.target.value);
              }}
              className="w-full rounded-md border bg-[var(--bg-app)] px-2 py-1 text-xs disabled:opacity-50"
            >
              {node.type !== "decision" ? (
                <option value="">No project linked…</option>
              ) : (
                !meta?.projectId && (
                  <option value="" disabled>
                    Select a project…
                  </option>
                )
              )}
              {allProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Quick Triage (for unprocessed captures) */}
        {showCaptureTriage && (
          <div className="pt-3 border-t space-y-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Quick Triage
            </div>
            <div className="flex items-center gap-1.5">
              {node.status !== "processed" && (
                <button
                  type="button"
                  disabled={triageBusy}
                  onClick={() => onQuickStatus(node.id, "processed")}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Processed
                </button>
              )}
              {node.status !== "archived" && (
                <button
                  type="button"
                  disabled={triageBusy}
                  onClick={() => onQuickStatus(node.id, "archived")}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                >
                  <Archive className="w-3 h-3" />
                  Archive
                </button>
              )}
            </div>
          </div>
        )}

        {loading && !detail ? (
          <div className="pt-3 border-t text-xs text-[var(--text-muted)]">
            Loading context…
          </div>
        ) : (
          <>
            {/* Summary & Notes Preview */}
            {entity && (entity.body.trim() || meta?.decision || meta?.context) && (
              <div className="pt-3 border-t space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  <FileText className="w-3 h-3" />
                  Notes &amp; Summary
                </div>
                {meta?.decision && (
                  <div className="rounded-lg border bg-[var(--bg-app)] p-2 text-xs text-[var(--text-primary)]">
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      Decision:{" "}
                    </span>
                    {meta.decision}
                  </div>
                )}
                {entity.body.trim() && (
                  <div className="text-xs leading-relaxed">
                    <MarkdownView
                      content={entity.body}
                      entitiesByTitle={entitiesByTitle}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Linked Tasks */}
            {detail && detail.tasks.length > 0 && (
              <div className="pt-3 border-t space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  <CheckSquare className="w-3 h-3" />
                  Linked Tasks ({detail.tasks.length})
                </div>
                <div className="space-y-1.5">
                  {detail.tasks.map((t) => (
                    <label
                      key={t.id}
                      className="flex items-start gap-2 rounded-lg border bg-[var(--bg-app)] p-2 cursor-pointer hover:bg-[var(--bg-hover)]/50 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={t.done}
                        disabled={togglingTaskId === t.id}
                        onChange={() => handleToggleTask(t)}
                        className="mt-0.5 h-3.5 w-3.5 rounded accent-indigo-500 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-xs leading-snug ${
                            t.done
                              ? "line-through text-[var(--text-muted)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {cleanTaskTitle(t.title)}
                        </div>
                        {(t.assignee || t.due_date) && (
                          <div className="flex items-center gap-2 mt-1 text-[10px] text-[var(--text-muted)]">
                            {t.assignee && <span>{t.assignee}</span>}
                            {t.due_date && <span>Due {t.due_date}</span>}
                          </div>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Connected Nodes */}
            {detail &&
              (detail.outgoingLinks.length > 0 || detail.backlinks.length > 0) && (
                <div className="pt-3 border-t space-y-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    <GitBranch className="w-3 h-3" />
                    Connected Nodes
                  </div>
                  <div className="space-y-1">
                    {detail.outgoingLinks.map((o, idx) => {
                      const targetId = o.target_id;
                      if (!targetId) return null;
                      const inGraph = visibleNodeIds.has(targetId);
                      return (
                        <button
                          key={`out-${targetId}-${idx}`}
                          type="button"
                          onClick={() => onSelectNodeId(targetId)}
                          className="w-full flex items-center justify-between gap-2 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors"
                          title={
                            inGraph
                              ? "Focus node in graph"
                              : "Node is filtered out of current graph view"
                          }
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <ArrowUpRight className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {o.target_title}
                            </span>
                          </span>
                          {(o.target_type || o.source_type) && (
                            <span className="text-[10px] text-[var(--text-muted)] capitalize shrink-0">
                              {o.target_type || o.source_type}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {detail.backlinks.map((b, idx) => {
                      const sourceId = b.source_id;
                      if (!sourceId) return null;
                      const inGraph = visibleNodeIds.has(sourceId);
                      return (
                        <button
                          key={`in-${sourceId}-${idx}`}
                          type="button"
                          onClick={() => onSelectNodeId(sourceId)}
                          className="w-full flex items-center justify-between gap-2 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors"
                          title={
                            inGraph
                              ? "Focus node in graph"
                              : "Node is filtered out of current graph view"
                          }
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <ArrowDownLeft className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {b.source_title || b.target_title}
                            </span>
                          </span>
                          {b.source_type && (
                            <span className="text-[10px] text-[var(--text-muted)] capitalize shrink-0">
                              {b.source_type}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
          </>
        )}
      </div>

      <BriefingDrawer
        entityId={briefingOpen ? node.id : null}
        onClose={() => setBriefingOpen(false)}
      />
    </aside>
  );
}
