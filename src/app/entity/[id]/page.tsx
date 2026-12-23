"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useApp } from "@/components/ThemeProvider";
import { EntityTypeBadge, StatusBadge } from "@/components/EntityBadge";
import { WikiEditor } from "@/components/WikiEditor";
import { MarkdownView } from "@/components/MarkdownView";
import { BacklinksPanel } from "@/components/BacklinksPanel";
import { RelatedContextPanel } from "@/components/RelatedContextPanel";
import { BriefingDrawer } from "@/components/BriefingDrawer";
import { EditTaskModal } from "@/components/EditTaskModal";
import { MeetingDetailView } from "@/components/MeetingDetailView";
import { StakeholderEmailModal } from "@/components/StakeholderEmailModal";
import type {
  Entity,
  EntityLink,
  EntityMeta,
  ProjectHorizon,
  RelatedContextItem,
  TaskItem,
} from "@/lib/types";
import { cleanTaskTitle, toggleCheckboxLine } from "@/lib/parser";
import {
  buildTeamsChatUrl,
  findStakeholderByName,
  resolveStakeholderTeamsInput,
} from "@/lib/teams";
import {
  ArrowLeft,
  Check,
  ClipboardList,
  ClipboardPaste,
  Edit3,
  Eye,
  FileText,
  Mail,
  MessageSquare,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

type ProjectSection =
  | "overview"
  | "slices"
  | "tasks"
  | "decisions"
  | "meetings"
  | "backlinks";

const PROJECT_SECTIONS: ProjectSection[] = [
  "overview",
  "slices",
  "tasks",
  "decisions",
  "meetings",
  "backlinks",
];

export default function EntityDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const {
    refreshTick,
    triggerRefresh,
    openImportMeeting,
    openStakeholderPrep,
    showUndoToast,
  } = useApp();

  const [entity, setEntity] = useState<Entity | null>(null);
  const [backlinks, setBacklinks] = useState<EntityLink[]>([]);
  const [relatedContext, setRelatedContext] = useState<RelatedContextItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [allEntities, setAllEntities] = useState<Entity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("");
  const [horizon, setHorizon] = useState<ProjectHorizon>("");
  const [quarter, setQuarter] = useState("");
  const [meta, setMeta] = useState<EntityMeta>({});
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  const [activeSection, setActiveSection] = useState<ProjectSection>("overview");
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [stakeholderEmailOpen, setStakeholderEmailOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [addingSlice, setAddingSlice] = useState(false);
  const [sliceTitle, setSliceTitle] = useState("");
  const [sliceSummary, setSliceSummary] = useState("");
  const [sliceHorizon, setSliceHorizon] = useState<ProjectHorizon>("now");
  const [sliceQuarter, setSliceQuarter] = useState("Q1 2027");
  const manualScrollLockRef = useRef<number>(0);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [detailRes, allRes] = await Promise.all([
        fetch(`/api/entities/${params.id}`),
        fetch("/api/entities"),
      ]);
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
      } else {
        setEntity(null);
        if (detailRes.status !== 404) {
          const err = await detailRes.json().catch(() => null);
          setLoadError(
            err?.error || `Failed to load entity (HTTP ${detailRes.status}).`
          );
        }
      }
      if (allRes.ok) {
        const a = await allRes.json();
        setAllEntities(a.entities || []);
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  useEffect(() => {
    if (entity?.type !== "project") return;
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
            visibleRatios.set(sec, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        if (Date.now() < manualScrollLockRef.current) return;
        // Highlight the first visible section in document order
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
  }, [entity?.id, entity?.type]);

  const scrollToSection = (section: ProjectSection) => {
    manualScrollLockRef.current = Date.now() + 600;
    setActiveSection(section);
    document
      .getElementById(`project-section-${section}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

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

  const handleCreateSlice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entity || !sliceTitle.trim()) return;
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
      triggerRefresh();
    }
  };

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

  const handlePatchMeta = async (metaPatch: Partial<EntityMeta>) => {
    if (!entity) return;
    const nextMeta = { ...meta, ...metaPatch };
    setMeta(nextMeta);
    await handleSave({ meta: nextMeta });
  };

  const handleSave = async (overridePatch?: Record<string, unknown>) => {
    if (!entity) return;
    setSaving(true);
    try {
      const payload = overridePatch || {
        title,
        body,
        status,
        horizon,
        quarter,
        meta,
      };
      const res = await fetch(`/api/entities/${entity.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 1800);
        setEditing(false);
        triggerRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entity) return;
    const deletedId = entity.id;
    const deletedTitle = entity.title;
    const res = await fetch(`/api/entities/${deletedId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      triggerRefresh();
      showUndoToast(`Moved "${deletedTitle}" to Trash`, async () => {
        await fetch("/api/trash", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: deletedId, action: "restore" }),
        });
        triggerRefresh();
        router.push(`/entity/${deletedId}`);
      });
      router.push("/");
    }
  };

  const handleToggleCheckbox = async (lineIdx: number, nextDone: boolean) => {
    if (!entity) return;
    const nextBody = toggleCheckboxLine(entity.body, lineIdx, nextDone);
    setBody(nextBody);
    await handleSave({ body: nextBody });
  };

  const handleToggleTask = async (task: TaskItem) => {
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: !task.done }),
    });
    triggerRefresh();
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
        <Link href="/" className="text-xs text-[var(--accent-text)] hover:underline">
          ← Back to Inbox
        </Link>
      </div>
    );
  }

  const linkedMeetings = backlinks.filter((b) => b.source_type === "meeting");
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
          {entity.type === "stakeholder" && (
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
            onClick={() => setEditing((e) => !e)}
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
              onClick={() => handleSave()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Saving..." : "Save"}
            </button>
          )}
          <button
            type="button"
            onClick={handleDelete}
            title="Delete"
            className="p-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--status-danger-soft)] text-[var(--text-muted)] hover:text-[var(--status-danger)] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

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

        {/* Type-specific Metadata Bar */}
        {entity.type === "project" && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t text-xs">
            <div>
              <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  handleSave({ status: e.target.value });
                }}
                className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
              >
                <option value="idea">Idea</option>
                <option value="planned">Planned</option>
                <option value="in_progress">In Progress</option>
                <option value="blocked">Blocked</option>
                <option value="shipped">Shipped</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                Horizon
              </label>
              <select
                value={horizon}
                onChange={(e) => {
                  const val = e.target.value as ProjectHorizon;
                  setHorizon(val);
                  handleSave({ horizon: val });
                }}
                className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
              >
                <option value="now">Now</option>
                <option value="next">Next</option>
                <option value="later">Later</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                Quarter
              </label>
              <select
                value={quarter || "unscheduled"}
                onChange={(e) => {
                  setQuarter(e.target.value);
                  handleSave({ quarter: e.target.value });
                }}
                className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
              >
                <option value="Q1 2027">Q1 2027</option>
                <option value="Q2 2027">Q2 2027</option>
                <option value="Q3 2027">Q3 2027</option>
                <option value="Q4 2027">Q4 2027</option>
                <option value="unscheduled">Unscheduled</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                Summary
              </label>
              {editing ? (
                <input
                  value={meta.summary || ""}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, summary: e.target.value }))
                  }
                  className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
                />
              ) : (
                <p className="text-[var(--text-secondary)] pt-1">
                  {entity.meta.summary || "—"}
                </p>
              )}
            </div>
            {(editing || parentProject) && (
              <div className="sm:col-span-4 pt-2 border-t flex items-center gap-2 flex-wrap">
                <span className="text-[10px] uppercase text-[var(--text-muted)]">
                  Parent Project:
                </span>
                {editing ? (
                  <select
                    value={meta.parentProjectId || ""}
                    onChange={(e) =>
                      setMeta((m) => ({
                        ...m,
                        parentProjectId: e.target.value || undefined,
                      }))
                    }
                    className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1 text-xs"
                  >
                    <option value="">None (top-level project)</option>
                    {projects
                      .filter((p) => p.id !== entity.id && !p.meta.parentProjectId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                  </select>
                ) : parentProject ? (
                  <Link
                    href={`/entity/${parentProject.id}`}
                    className="inline-flex items-center gap-1 rounded bg-indigo-500/10 px-2 py-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    ↳ Slice of {parentProject.title}
                  </Link>
                ) : null}
              </div>
            )}
          </div>
        )}

        {entity.type === "decision" && (
          <div className="space-y-3 pt-2 border-t text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    handleSave({ status: e.target.value });
                  }}
                  className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
                >
                  <option value="proposed">Proposed</option>
                  <option value="accepted">Accepted</option>
                  <option value="superseded">Superseded</option>
                  <option value="revisited">Revisited</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={meta.date || ""}
                  onChange={(e) => {
                    const nextMeta = { ...meta, date: e.target.value };
                    setMeta(nextMeta);
                    if (!editing) handleSave({ meta: nextMeta });
                  }}
                  className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
                  Linked Project <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={meta.projectId || ""}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const nextMeta = { ...meta, projectId: e.target.value };
                    setMeta(nextMeta);
                    if (!editing) handleSave({ meta: nextMeta });
                  }}
                  className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
                >
                  {!meta.projectId && (
                    <option value="" disabled>
                      Select a project...
                    </option>
                  )}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div className="rounded-lg border bg-[var(--bg-app)] p-3">
                <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                  Context
                </div>
                {editing ? (
                  <textarea
                    rows={3}
                    value={meta.context || ""}
                    onChange={(e) =>
                      setMeta((m) => ({ ...m, context: e.target.value }))
                    }
                    className="w-full bg-transparent focus:outline-none"
                  />
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {entity.meta.context || "—"}
                  </p>
                )}
              </div>
              <div className="rounded-lg border bg-[var(--bg-app)] p-3">
                <div className="text-[10px] font-semibold uppercase text-amber-600 dark:text-amber-400 mb-1">
                  Decision
                </div>
                {editing ? (
                  <textarea
                    rows={3}
                    value={meta.decision || ""}
                    onChange={(e) =>
                      setMeta((m) => ({ ...m, decision: e.target.value }))
                    }
                    className="w-full bg-transparent focus:outline-none"
                  />
                ) : (
                  <p className="text-xs text-[var(--text-primary)] font-medium">
                    {entity.meta.decision || "—"}
                  </p>
                )}
              </div>
              <div className="rounded-lg border bg-[var(--bg-app)] p-3">
                <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
                  Rationale &amp; Trade-offs
                </div>
                {editing ? (
                  <textarea
                    rows={3}
                    value={meta.rationale || ""}
                    onChange={(e) =>
                      setMeta((m) => ({ ...m, rationale: e.target.value }))
                    }
                    className="w-full bg-transparent focus:outline-none"
                  />
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {entity.meta.rationale || "—"}
                  </p>
                )}
              </div>
            </div>

            {/* Decision Teams Reminder Links */}
            {(editing ||
              entity.meta.teamsLink ||
              (entity.meta.stakeholders &&
                entity.meta.stakeholders.length > 0)) && (
              <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] uppercase text-[var(--text-muted)]">
                    Teams Reminder:
                  </span>
                  {(entity.meta.stakeholders || []).map((name) => {
                    const stk = findStakeholderByName(allEntities, name);
                    const url = stk
                      ? buildTeamsChatUrl(
                          resolveStakeholderTeamsInput(stk),
                          `Following up on decision: "${entity.title}" (${entity.status || "proposed"})`
                        )
                      : null;
                    if (!url) return null;
                    return (
                      <a
                        key={name}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                      >
                        <MessageSquare className="w-3 h-3" />
                        Message {name}
                      </a>
                    );
                  })}
                  {entity.meta.teamsLink && (() => {
                    const directUrl = buildTeamsChatUrl(
                      entity.meta.teamsLink,
                      `Following up on decision: "${entity.title}" (${entity.status || "proposed"})`
                    );
                    return directUrl ? (
                      <a
                        href={directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                      >
                        <MessageSquare className="w-3 h-3" />
                        Message on Teams
                      </a>
                    ) : null;
                  })()}
                </div>
                {editing && (
                  <input
                    value={meta.teamsLink || ""}
                    onChange={(e) =>
                      setMeta((m) => ({ ...m, teamsLink: e.target.value }))
                    }
                    placeholder="Teams link or email/UPN (optional)"
                    className="w-64 rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {entity.type === "stakeholder" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t text-xs">
            <div>
              <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                Role
              </span>
              {editing ? (
                <input
                  value={meta.role || ""}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, role: e.target.value }))
                  }
                  className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
                />
              ) : (
                <span className="font-medium">{entity.meta.role || "—"}</span>
              )}
            </div>
            <div>
              <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                Team
              </span>
              {editing ? (
                <input
                  value={meta.team || ""}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, team: e.target.value }))
                  }
                  className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
                />
              ) : (
                <span className="font-medium">{entity.meta.team || "—"}</span>
              )}
            </div>
            <div>
              <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                Email ID
              </span>
              {editing ? (
                <input
                  type="email"
                  value={meta.email || ""}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, email: e.target.value }))
                  }
                  placeholder="name@company.com"
                  className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
                />
              ) : editingEmail ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmedEmail = emailDraft.trim();
                    const hadLegacyEmailInTeamsLink =
                      Boolean(entity.meta.teamsLink) &&
                      !/^https?:\/\//i.test(entity.meta.teamsLink || "");
                    await handlePatchMeta({
                      email: trimmedEmail || undefined,
                      ...(hadLegacyEmailInTeamsLink
                        ? { teamsLink: undefined }
                        : {}),
                    });
                    setEditingEmail(false);
                  }}
                  className="mt-1 flex items-center gap-1"
                >
                  <input
                    type="email"
                    autoFocus
                    value={emailDraft}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    placeholder="name@company.com"
                    className="min-w-0 flex-1 rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    title="Save email ID"
                    className="rounded border bg-[var(--accent)] px-1.5 py-1 text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingEmail(false)}
                    className="rounded border px-1.5 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancel
                  </button>
                </form>
              ) : (() => {
                const displayedEmail =
                  entity.meta.email ||
                  (entity.meta.teamsLink &&
                  !/^https?:\/\//i.test(entity.meta.teamsLink)
                    ? entity.meta.teamsLink
                    : "");
                return displayedEmail ? (
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="font-medium break-all">
                      {displayedEmail}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailDraft(displayedEmail);
                        setEditingEmail(true);
                      }}
                      title="Edit email ID"
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailDraft("");
                      setEditingEmail(true);
                    }}
                    className="mt-0.5 inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
                  >
                    <Plus className="w-3 h-3" />
                    Add email ID
                  </button>
                );
              })()}
            </div>
            <div>
              <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                Teams Link
              </span>
              {editing ? (
                <input
                  value={meta.teamsLink || ""}
                  onChange={(e) =>
                    setMeta((m) => ({ ...m, teamsLink: e.target.value }))
                  }
                  placeholder="Auto-linked from email, or custom URL"
                  className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
                />
              ) : (() => {
                const url = buildTeamsChatUrl(
                  resolveStakeholderTeamsInput(entity)
                );
                return url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-300 hover:underline"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Message on Teams
                  </a>
                ) : (
                  <span className="text-[var(--text-muted)]">
                    Add email ID to link
                  </span>
                );
              })()}
            </div>
          </div>
        )}

        {entity.type === "meeting" && (
          <div className="flex items-center gap-4 flex-wrap pt-2 border-t text-xs text-[var(--text-secondary)]">
            <span>Date: {entity.meta.date || entity.created_at.slice(0, 10)}</span>
            {entity.meta.attendees && entity.meta.attendees.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span>Attendees:</span>
                {entity.meta.attendees.map((a) => (
                  <span
                    key={a}
                    className="rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2 py-0.5 text-[11px]"
                  >
                    {a}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Project Single Scrollable View with Sticky Quick-Jump Links */}
      {entity.type === "project" ? (
        <div className="space-y-6">
          <nav
            aria-label="Project sections"
            className="sticky top-0 z-10 -mx-1 px-1 py-2 bg-[var(--bg-app)]/90 backdrop-blur"
          >
            <div className="inline-flex flex-wrap rounded-md border bg-[var(--bg-inset)] p-0.5">
              {(
                [
                  ["overview", "Overview & Notes"],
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
                <WikiEditor value={body} onChange={setBody} rows={12} />
              ) : (
                <MarkdownView
                  content={entity.body}
                  entitiesByTitle={entitiesByTitle}
                  onToggleCheckbox={handleToggleCheckbox}
                />
              )}
            </div>
          </section>

          {/* 1b. Thin Slices */}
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
                  setSliceQuarter(quarter || "Q1 2027");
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
                  <select
                    value={sliceQuarter}
                    onChange={(e) => setSliceQuarter(e.target.value)}
                    className="rounded-md border bg-[var(--bg-app)] px-2 py-1.5 text-xs"
                  >
                    <option value="Q1 2027">Q1 2027</option>
                    <option value="Q2 2027">Q2 2027</option>
                    <option value="Q3 2027">Q3 2027</option>
                    <option value="Q4 2027">Q4 2027</option>
                    <option value="unscheduled">Unscheduled</option>
                  </select>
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
                    href={`/entity/${sl.id}`}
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

          {/* 2. Tasks */}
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
                tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={t.done}
                        onChange={() => handleToggleTask(t)}
                        className="h-4 w-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
                      />
                      {t.source_entity_id && t.source_entity_id !== entity.id ? (
                        <Link
                          href={`/entity/${t.source_entity_id}`}
                          className={`text-sm hover:text-[var(--accent-text)] hover:underline truncate ${
                            t.done
                              ? "line-through text-[var(--text-muted)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {cleanTaskTitle(t.title)}
                        </Link>
                      ) : (
                        <span
                          className={`text-sm truncate ${
                            t.done
                              ? "line-through text-[var(--text-muted)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {cleanTaskTitle(t.title)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {t.due_date && (
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          {t.due_date}
                        </span>
                      )}
                      <select
                        value={t.assignee}
                        onChange={async (e) => {
                          await fetch(`/api/tasks/${t.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ assignee: e.target.value }),
                          });
                          triggerRefresh();
                        }}
                        aria-label="Task owner"
                        className="rounded border bg-[var(--bg-app)] px-2 py-0.5 text-xs text-rose-600 dark:text-rose-400 shrink-0"
                      >
                        <option value="">Unassigned</option>
                        {allEntities
                          .filter((e) => e.type === "stakeholder")
                          .map((s) => (
                            <option key={s.id} value={s.title}>
                              {s.title}
                            </option>
                          ))}
                        {t.assignee &&
                          !allEntities.some(
                            (e) =>
                              e.type === "stakeholder" &&
                              e.title.toLowerCase() === t.assignee.toLowerCase()
                          ) && <option value={t.assignee}>{t.assignee}</option>}
                      </select>
                      <button
                        type="button"
                        onClick={() => setEditingTask(t)}
                        title="Edit task (date, owner, priority)"
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* 3. Decisions */}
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

          {/* 4. Meetings */}
          <section
            id="project-section-meetings"
            data-section="meetings"
            className="scroll-mt-14 space-y-2"
          >
            <BacklinksPanel
              title="Meetings"
              backlinks={linkedMeetings}
              emptyMessage="No meetings linked to this project yet."
            />
          </section>

          {/* 5. Backlinks & Related Context */}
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
      ) : entity.type === "meeting" ? (
        <MeetingDetailView
          entity={entity}
          tasks={tasks.filter((t) => t.source_entity_id === entity.id)}
          backlinks={backlinks}
          decisions={meetingDecisions}
          projects={projects}
          stakeholders={allEntities.filter((e) => e.type === "stakeholder")}
          entitiesByTitle={entitiesByTitle}
          globalEditing={editing}
          onPatchMeta={handlePatchMeta}
          onSaveBody={async (nextBody) => {
            setBody(nextBody);
            await handleSave({ body: nextBody });
          }}
          onToggleTask={handleToggleTask}
          onToggleCheckbox={handleToggleCheckbox}
          onRefresh={triggerRefresh}
        />
      ) : entity.type === "stakeholder" ? (
        /* Stakeholder 2-Column Context Layout */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Left/Center Area: Tasks, Meetings, Decisions, Projects, Notes */}
          <div className="lg:col-span-2 space-y-5">
            {editing && (
              <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-5 space-y-2">
                <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Notes
                </h2>
                <WikiEditor value={body} onChange={setBody} rows={10} />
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
                          onChange={() => handleToggleTask(t)}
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
                                  href={`/entity/${t.project_id}`}
                                  className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                                >
                                  {t.project_title}
                                </Link>
                              )}
                              {t.source_entity_id && t.source_entity_title && (
                                <Link
                                  href={`/entity/${t.source_entity_id}`}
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
                        <button
                          type="button"
                          onClick={() => setEditingTask(t)}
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
                      onClick={() => setEditing(true)}
                      className="text-xs text-[var(--accent-text)] hover:underline"
                    >
                      Add notes
                    </button>
                  )}
                </div>
                <MarkdownView
                  content={entity.body}
                  entitiesByTitle={entitiesByTitle}
                  onToggleCheckbox={handleToggleCheckbox}
                />
              </div>
            )}
          </div>

          {/* Right Sidebar: Profile, Stats, Other Mentions, Related Context */}
          <div className="space-y-4">
            <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-4 space-y-3">
              <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Stakeholder Context
              </h3>
              {(entity.meta.role ||
                entity.meta.team ||
                resolveStakeholderTeamsInput(entity)) && (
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
                  {(() => {
                    const url = buildTeamsChatUrl(
                      resolveStakeholderTeamsInput(entity)
                    );
                    return url ? (
                      <div className="pt-1">
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                        >
                          <MessageSquare className="w-3 h-3" />
                          Message on Teams
                        </a>
                      </div>
                    ) : null;
                  })()}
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
                      setBody((prev) =>
                        `${prev.trimEnd()}\n- [[${linkTitle}]]`.trimStart()
                      )
                  : undefined
              }
            />
          </div>
        </div>
      ) : (
        /* Non-project Body + Backlinks */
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
          stakeholders={allEntities.filter((e) => e.type === "stakeholder")}
          onClose={() => setStakeholderEmailOpen(false)}
        />
      )}
      {editingTask && (
        <EditTaskModal
          task={editingTask}
          projects={projects}
          stakeholders={allEntities.filter((e) => e.type === "stakeholder")}
          onClose={() => setEditingTask(null)}
          onSaved={triggerRefresh}
        />
      )}
    </div>
  );
}
