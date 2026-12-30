"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useModals, useWorkspace } from "@/components/ThemeProvider";
import { EntityTypeBadge, StatusBadge } from "@/components/EntityBadge";
import { WikiEditor } from "@/components/WikiEditor";
import { MarkdownView } from "@/components/MarkdownView";
import { BacklinksPanel } from "@/components/BacklinksPanel";
import { RelatedContextPanel } from "@/components/RelatedContextPanel";
import { BriefingDrawer } from "@/components/BriefingDrawer";
import { EditTaskModal } from "@/components/EditTaskModal";
import { ModalShell } from "@/components/ModalShell";
import { MeetingDetailView } from "@/components/MeetingDetailView";
import { StakeholderEmailModal } from "@/components/StakeholderEmailModal";
import { EntityMetadataBar } from "@/components/entity/EntityMetadataBar";
import { ProjectDetailView } from "@/components/entity/ProjectDetailView";
import { StakeholderDetailView } from "@/components/entity/StakeholderDetailView";
import type {
  Entity,
  EntityLink,
  EntityMeta,
  ProjectHorizon,
  RelatedContextItem,
  TaskItem,
} from "@/lib/types";
import { toggleCheckboxLine } from "@/lib/parser";
import { buildTeamsChatUrl, resolveStakeholderTeamsInput } from "@/lib/teams";
import {
  formatMeetingContext,
  formatProjectContext,
  type ContextExportMode,
} from "@/lib/context-export";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Check,
  CheckSquare,
  ClipboardList,
  ClipboardPaste,
  Copy,
  Edit3,
  Eye,
  FileText,
  Mail,
  MessageSquare,
  Save,
  Trash2,
} from "lucide-react";

export function EntityDetailPageClient({ entityId }: { entityId: string }) {
  const router = useRouter();
  const { refreshTick, triggerRefresh } = useWorkspace();
  const { openImportMeeting, openStakeholderPrep, showUndoToast } = useModals();

  const [entity, setEntity] = useState<Entity | null>(null);
  const [backlinks, setBacklinks] = useState<EntityLink[]>([]);
  const [relatedContext, setRelatedContext] = useState<RelatedContextItem[]>(
    []
  );
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [allEntities, setAllEntities] = useState<Entity[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("");
  const [horizon, setHorizon] = useState<ProjectHorizon>("");
  const [quarter, setQuarter] = useState("");
  const [meta, setMeta] = useState<EntityMeta>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedToast, setSavedToast] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [stakeholderEmailOpen, setStakeholderEmailOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [deleteConfirmImpact, setDeleteConfirmImpact] = useState<{
    slices: number;
    meetings: number;
    decisions: number;
    tasks: number;
    total: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedMode, setCopiedMode] = useState<ContextExportMode | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const requestKey = `${entityId}:${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/entities/${entityId}`, { signal: controller.signal }),
      fetch("/api/entities", { signal: controller.signal }),
    ])
      .then(async ([detailRes, allRes]) => {
        if (controller.signal.aborted) return;
        if (detailRes.ok) {
          const d = await detailRes.json();
          setEntity(d.entity);
          setBacklinks(d.backlinks || []);
          setRelatedContext(d.relatedContext || []);
          setTasks(d.tasks || []);
          setTitle(d.entity.title);
          setBody(d.entity.body);
          setStatus(d.entity.status || "");
          setHorizon(d.entity.horizon || "");
          setQuarter(d.entity.quarter || "");
          setMeta(d.entity.meta || {});
          setLoadError(null);
        } else {
          setEntity(null);
          if (detailRes.status !== 404) {
            const err = await detailRes.json().catch(() => null);
            setLoadError(
              err?.error || `Failed to load entity (HTTP ${detailRes.status}).`
            );
          } else {
            setLoadError(null);
          }
        }
        if (allRes.ok) {
          const a = await allRes.json();
          setAllEntities(a.entities || []);
        }
        setLoadedKey(requestKey);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoadedKey(requestKey);
        }
      });

    return () => controller.abort();
  }, [entityId, requestKey]);

  const entitiesByTitle = useMemo(() => {
    const m = new Map<string, Entity>();
    for (const e of allEntities) {
      m.set(e.title.toLowerCase(), e);
    }
    return m;
  }, [allEntities]);

  const projects = useMemo(
    () => allEntities.filter((e) => e.type === "project"),
    [allEntities]
  );

  const stakeholders = useMemo(
    () => allEntities.filter((e) => e.type === "stakeholder"),
    [allEntities]
  );

  const meetings = useMemo(
    () => allEntities.filter((e) => e.type === "meeting"),
    [allEntities]
  );

  const projectSlices = useMemo(() => {
    if (!entity || entity.type !== "project") return [];
    return projects.filter((p) => p.meta.parentProjectId === entity.id);
  }, [entity, projects]);

  const parentProject = useMemo(() => {
    if (!entity || entity.type !== "project" || !entity.meta.parentProjectId) {
      return null;
    }
    return projects.find((p) => p.id === entity.meta.parentProjectId) || null;
  }, [entity, projects]);

  const meetingDecisions = useMemo(() => {
    if (!entity || entity.type !== "meeting") return [];
    return allEntities.filter(
      (e) =>
        e.type === "decision" &&
        (e.meta.meetingId === entity.id ||
          backlinks.some((b) => b.source_id === e.id) ||
          entity.body.toLowerCase().includes(`[[${e.title.toLowerCase()}]]`))
    );
  }, [allEntities, backlinks, entity]);

  const linkedMeetings = useMemo(() => {
    const bySourceId = new Map<string, EntityLink>();
    for (const b of backlinks) {
      if (b.source_type === "meeting") {
        bySourceId.set(b.source_id, b);
      }
    }
    if (entity?.type === "project") {
      for (const m of meetings) {
        if (m.meta.projectId === entity.id && !bySourceId.has(m.id)) {
          bySourceId.set(m.id, {
            source_id: m.id,
            source_title: m.title,
            source_type: "meeting",
            source_updated_at: m.updated_at,
            target_id: entity.id,
            target_title: entity.title,
            context_snippet: m.meta.date
              ? `Date: ${m.meta.date}`
              : "Linked project",
          });
        }
      }
    }
    return Array.from(bySourceId.values());
  }, [backlinks, entity, meetings]);

  const showSavedFlash = () => {
    setSavedToast(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSavedToast(false), 1800);
  };

  const handleSave = async (
    overridePatch?: Record<string, unknown>,
    options?: { keepEditing?: boolean }
  ) => {
    if (!entity) return;
    setSaving(true);
    setSaveError("");
    try {
      const payload = overridePatch || {
        title,
        body,
        status,
        horizon,
        quarter,
        meta,
      };
      let res: Response;
      try {
        res = await fetch(`/api/entities/${entity.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        const detail =
          err instanceof Error && err.message ? ` (${err.message})` : "";
        setSaveError(`Network error while saving changes${detail}.`);
        return;
      }

      if (res.ok) {
        showSavedFlash();
        if (!options?.keepEditing) {
          setEditing(false);
        }
        triggerRefresh();
      } else {
        const err = await res.json().catch(() => null);
        setSaveError(
          err?.error || `Failed to save changes (HTTP ${res.status}).`
        );
      }
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Unexpected error while saving changes."
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePatchMeta = async (metaPatch: Partial<EntityMeta>) => {
    if (!entity) return;
    const nextMeta = { ...meta, ...metaPatch };
    setMeta(nextMeta);
    await handleSave({ meta: metaPatch }, { keepEditing: editing });
  };

  const handlePatchMetaRaw = async (metaPatch: Record<string, unknown>) => {
    if (!entity) return;
    await handleSave({ meta: metaPatch }, { keepEditing: editing });
  };

  const executeDelete = async (childAction?: "unlink" | "cascade") => {
    if (!entity) return;
    setDeleting(true);
    try {
      const deletedId = entity.id;
      const deletedTitle = entity.title;
      const deletedType = entity.type;
      const qs = childAction ? `?childAction=${childAction}` : "";
      const res = await fetch(`/api/entities/${deletedId}${qs}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleteConfirmImpact(null);
        triggerRefresh();
        showUndoToast(`Moved "${deletedTitle}" to Trash`, async () => {
          await fetch("/api/trash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: deletedId, action: "restore" }),
          });
          triggerRefresh();
          router.push(entityHref(deletedId));
        });

        const fallbackByType: Record<Entity["type"], string> = {
          project: "/projects",
          meeting: "/meetings",
          decision: "/decisions",
          stakeholder: "/stakeholders",
          capture: "/",
          note: "/",
        };
        const isExternalReferrer =
          typeof document !== "undefined" &&
          document.referrer !== "" &&
          (() => {
            try {
              return new URL(document.referrer).origin !== window.location.origin;
            } catch {
              return true;
            }
          })();

        if (
          typeof window !== "undefined" &&
          window.history.length > 1 &&
          !isExternalReferrer
        ) {
          router.back();
        } else {
          router.push(fallbackByType[deletedType] || "/");
        }
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleDelete = async () => {
    if (!entity) return;
    if (entity.type === "project" || entity.type === "meeting") {
      try {
        const res = await fetch(`/api/entities/${entity.id}?impact=1`);
        if (res.ok) {
          const data = await res.json();
          if (data?.impact?.total > 0) {
            setDeleteConfirmImpact(data.impact);
            return;
          }
        }
      } catch {
        // Fall back to direct delete if impact check fails
      }
    }
    await executeDelete();
  };

  const handleToggleCheckbox = async (lineIdx: number, nextDone: boolean) => {
    if (!entity) return;
    const nextBody = toggleCheckboxLine(entity.body, lineIdx, nextDone);
    setBody(nextBody);
    await handleSave({ body: nextBody }, { keepEditing: editing });
  };

  const handleToggleTask = async (task: TaskItem) => {
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: !task.done }),
    });
    triggerRefresh();
  };

  const handleCopyContext = async (mode: ContextExportMode) => {
    if (!entity) return;
    let text = "";
    if (entity.type === "project") {
      const backlinkIds = new Set(backlinks.map((b) => b.source_id));
      const projectDecisions = allEntities.filter(
        (e) =>
          e.type === "decision" &&
          (e.meta.projectId === entity.id || backlinkIds.has(e.id))
      );
      const projectMeetings = allEntities.filter(
        (e) =>
          e.type === "meeting" &&
          (e.meta.projectId === entity.id || backlinkIds.has(e.id))
      );
      text = formatProjectContext(
        {
          project: entity,
          parentProject,
          slices: projectSlices,
          tasks,
          decisions: projectDecisions,
          meetings: projectMeetings,
        },
        mode
      );
    } else if (entity.type === "meeting") {
      const linkedProject = entity.meta.projectId
        ? projects.find((p) => p.id === entity.meta.projectId) ?? null
        : null;
      text = formatMeetingContext(
        {
          meeting: entity,
          project: linkedProject,
          tasks: tasks.filter((t) => t.source_entity_id === entity.id),
          decisions: meetingDecisions,
        },
        mode
      );
    }
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (loading && !entity) {
    return (
      <div className="max-w-4xl mx-auto py-12 text-sm text-[var(--text-muted)]">
        Loading...
      </div>
    );
  }

  if (!entity) {
    return (
      <div className="max-w-4xl mx-auto py-12 space-y-3">
        <p className="text-sm text-[var(--text-muted)]">
          {loadError || "Entity not found."}
        </p>
        <Link
          href="/"
          className="text-xs text-[var(--accent-text)] hover:underline"
        >
          ← Back to Inbox
        </Link>
      </div>
    );
  }

  const linkedDecisions = backlinks.filter((b) => b.source_type === "decision");
  const linkedProjects = backlinks.filter((b) => b.source_type === "project");
  const otherMentions = backlinks.filter(
    (b) =>
      b.source_type !== "meeting" &&
      b.source_type !== "decision" &&
      b.source_type !== "project"
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>

        <div className="flex items-center gap-2">
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
          {(entity.type === "project" || entity.type === "meeting") && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyContext("full")}
                title="Copy full context as Markdown"
                className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
              >
                {copiedMode === "full" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    Copied Context
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    Copy Context
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyContext("concise")}
                title="Copy concise summary as Markdown"
                className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
              >
                {copiedMode === "concise" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    Copied Summary
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    Copy Summary
                  </>
                )}
              </button>
            </>
          )}
          {entity.type === "project" && (
            <button
              type="button"
              onClick={() => openImportMeeting(entity.id)}
              className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[var(--status-success)]" />
              Import Report
            </button>
          )}
          {entity.type === "stakeholder" && (() => {
            const stakeholderTeamsUrl = buildTeamsChatUrl(
              resolveStakeholderTeamsInput(entity)
            );
            return (
              <>
                <button
                  type="button"
                  onClick={() => openStakeholderPrep(entity.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
                >
                  <ClipboardList className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  1:1 Prep
                </button>
                <button
                  type="button"
                  onClick={() => setStakeholderEmailOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  Email
                </button>
                {stakeholderTeamsUrl && (
                  <a
                    href={stakeholderTeamsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors text-indigo-600 dark:text-indigo-300"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Message on Teams
                  </a>
                )}
              </>
            );
          })()}
          {(entity.type === "capture" || entity.type === "note") && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/tasks", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      title: entity.title,
                      source_entity_id: entity.id,
                    }),
                  });
                  if (res.ok) {
                    showSavedFlash();
                    triggerRefresh();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
              >
                <CheckSquare className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Add Task
              </button>
              <button
                type="button"
                onClick={async () => {
                  const taskRes = await fetch("/api/tasks", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      title: entity.title,
                    }),
                  });
                  if (!taskRes.ok) return;
                  const delRes = await fetch(`/api/entities/${entity.id}`, {
                    method: "DELETE",
                  });
                  if (delRes.ok) {
                    const deletedId = entity.id;
                    const deletedTitle = entity.title;
                    triggerRefresh();
                    showUndoToast(
                      `Converted "${deletedTitle}" to task & moved to Trash`,
                      async () => {
                        await fetch("/api/trash", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            id: deletedId,
                            action: "restore",
                          }),
                        });
                        triggerRefresh();
                      }
                    );
                    router.push("/tasks");
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Convert to Task
              </button>
            </>
          )}
          {(entity.type === "meeting" || entity.type === "stakeholder") && (
            <button
              type="button"
              onClick={() => setBriefingOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              Briefing
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSaveError("");
              setEditing((e) => !e);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors"
          >
            {editing ? (
              <>
                <Eye className="w-3.5 h-3.5" />
                Preview
              </>
            ) : (
              <>
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </>
            )}
          </button>
          {editing && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Saving..." : "Save"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDelete()}
            title="Delete"
            className="p-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--status-danger-soft)] text-[var(--text-muted)] hover:text-[var(--status-danger)] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Header & Metadata */}
      <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-5 space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <EntityTypeBadge type={entity.type} />
          <StatusBadge status={status} />
          {entity.tags?.map((tag) => (
            <span
              key={tag}
              className="rounded border bg-[var(--bg-inset)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--status-info)]"
            >
              #{tag}
            </span>
          ))}
        </div>

        {editing ? (
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full text-2xl font-semibold tracking-[-0.02em] bg-transparent border-b pb-1 focus:outline-none focus:border-[var(--accent-text)]"
          />
        ) : (
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {entity.title}
          </h1>
        )}

        <EntityMetadataBar
          entity={entity}
          editing={editing}
          saving={saving}
          status={status}
          horizon={horizon}
          quarter={quarter}
          meta={meta}
          projects={projects}
          allEntities={allEntities}
          parentProject={parentProject}
          onChangeStatus={setStatus}
          onChangeHorizon={setHorizon}
          onChangeQuarter={setQuarter}
          onChangeMeta={setMeta}
          onQuickSave={(patch) => handleSave(patch, { keepEditing: false })}
          onPatchMetaRaw={handlePatchMetaRaw}
        />
      </div>

      {/* Type-specific Main Content */}
      {entity.type === "project" ? (
        <ProjectDetailView
          entity={entity}
          editing={editing}
          body={body}
          horizon={horizon}
          quarter={quarter}
          tasks={tasks}
          projectSlices={projectSlices}
          projects={projects}
          stakeholders={stakeholders}
          allMeetings={meetings}
          backlinks={backlinks}
          linkedDecisions={linkedDecisions}
          linkedMeetings={linkedMeetings}
          relatedContext={relatedContext}
          entitiesByTitle={entitiesByTitle}
          onChangeBody={setBody}
          onToggleCheckbox={handleToggleCheckbox}
          onToggleTask={handleToggleTask}
          onEditTask={setEditingTask}
          onRefresh={triggerRefresh}
          onPatchMetaRaw={handlePatchMetaRaw}
        />
      ) : entity.type === "meeting" ? (
        <MeetingDetailView
          entity={entity}
          tasks={tasks.filter((t) => t.source_entity_id === entity.id)}
          backlinks={backlinks}
          decisions={meetingDecisions}
          projects={projects}
          stakeholders={stakeholders}
          entitiesByTitle={entitiesByTitle}
          globalEditing={editing}
          draftSummary={meta.summary || ""}
          draftBody={body}
          onChangeDraftSummary={(next) =>
            setMeta((m) => ({ ...m, summary: next }))
          }
          onChangeDraftBody={setBody}
          onPatchMeta={handlePatchMeta}
          onSaveBody={async (nextBody) => {
            setBody(nextBody);
            await handleSave({ body: nextBody }, { keepEditing: editing });
          }}
          onToggleTask={handleToggleTask}
          onToggleCheckbox={handleToggleCheckbox}
          onRefresh={triggerRefresh}
        />
      ) : entity.type === "stakeholder" ? (
        <StakeholderDetailView
          entity={entity}
          editing={editing}
          body={body}
          tasks={tasks}
          linkedMeetings={linkedMeetings}
          linkedDecisions={linkedDecisions}
          linkedProjects={linkedProjects}
          otherMentions={otherMentions}
          relatedContext={relatedContext}
          entitiesByTitle={entitiesByTitle}
          onStartEditing={() => setEditing(true)}
          onChangeBody={setBody}
          onToggleCheckbox={handleToggleCheckbox}
          onToggleTask={handleToggleTask}
          onEditTask={setEditingTask}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-xl border bg-[var(--bg-card)] p-5">
              {editing ? (
                <WikiEditor value={body} onChange={setBody} rows={12} />
              ) : (
                <MarkdownView
                  content={entity.body}
                  entitiesByTitle={entitiesByTitle}
                  onToggleCheckbox={handleToggleCheckbox}
                />
              )}
            </div>
          </div>

          <div className="space-y-4">
            <BacklinksPanel backlinks={backlinks} />
            <RelatedContextPanel
              items={relatedContext}
              onInsertLink={
                editing
                  ? (linkTitle) =>
                      setBody((prev) =>
                        `${prev.trimEnd()}\n- [[${linkTitle}]]`.trimStart()
                      )
                  : undefined
              }
            />
          </div>
        </div>
      )}

      <BriefingDrawer
        entityId={briefingOpen ? entity.id : null}
        onClose={() => setBriefingOpen(false)}
      />
      {stakeholderEmailOpen && entity.type === "stakeholder" && (
        <StakeholderEmailModal
          stakeholderId={entity.id}
          stakeholders={stakeholders}
          onClose={() => setStakeholderEmailOpen(false)}
        />
      )}
      {editingTask && (
        <EditTaskModal
          task={editingTask}
          projects={projects}
          stakeholders={stakeholders}
          onClose={() => setEditingTask(null)}
          onSaved={triggerRefresh}
        />
      )}
      {deleteConfirmImpact && (
        <ModalShell
          title={`Delete ${entity.type === "project" ? "Project" : "Meeting"}`}
          onClose={() => {
            if (!deleting) setDeleteConfirmImpact(null);
          }}
          maxWidthClass="max-w-md"
        >
          <div className="p-4 space-y-4 text-xs">
            <p className="text-[var(--text-secondary)] leading-relaxed">
              <span className="font-semibold text-[var(--text-primary)]">
                {entity.title}
              </span>{" "}
              has linked items:
            </p>
            <ul className="rounded-lg border bg-[var(--bg-inset)] px-3 py-2 space-y-1 text-[var(--text-secondary)]">
              {deleteConfirmImpact.slices > 0 && (
                <li>
                  • {deleteConfirmImpact.slices}{" "}
                  {deleteConfirmImpact.slices === 1
                    ? "thin slice"
                    : "thin slices"}
                </li>
              )}
              {deleteConfirmImpact.meetings > 0 && (
                <li>
                  • {deleteConfirmImpact.meetings}{" "}
                  {deleteConfirmImpact.meetings === 1 ? "meeting" : "meetings"}
                </li>
              )}
              {deleteConfirmImpact.decisions > 0 && (
                <li>
                  • {deleteConfirmImpact.decisions}{" "}
                  {deleteConfirmImpact.decisions === 1
                    ? "decision"
                    : "decisions"}
                </li>
              )}
              {deleteConfirmImpact.tasks > 0 && (
                <li>
                  • {deleteConfirmImpact.tasks}{" "}
                  {deleteConfirmImpact.tasks === 1 ? "task" : "tasks"}
                </li>
              )}
            </ul>
            <p className="text-[11px] text-[var(--text-muted)]">
              You can keep those child items active and unlink them, or cascade
              delete all of them (child entities move to Trash; linked tasks are
              deleted).
            </p>
            <div className="flex items-center justify-end gap-2 flex-wrap pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteConfirmImpact(null)}
                className="rounded-md border px-3 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void executeDelete("unlink")}
                className="rounded-md border bg-[var(--bg-card)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                Delete &amp; Unlink
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void executeDelete("cascade")}
                className="rounded-md bg-rose-600 hover:bg-rose-700 px-3 py-1.5 font-medium text-white disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete All"}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
