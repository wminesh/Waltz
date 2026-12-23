"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MarkdownView } from "./MarkdownView";
import { WikiEditor } from "./WikiEditor";
import { BacklinksPanel } from "./BacklinksPanel";
import { StatusBadge } from "./EntityBadge";
import { EditTaskModal } from "./EditTaskModal";
import { MeetingEmailModal } from "./MeetingEmailModal";
import type { Entity, EntityLink, EntityMeta, TaskItem } from "@/lib/types";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileText,
  GitCommitHorizontal,
  Link2,
  ListChecks,
  Mail,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";

type MeetingSection =
  | "summary"
  | "outcomes"
  | "blockers"
  | "actions"
  | "decisions"
  | "risks"
  | "more";

interface MeetingDetailViewProps {
  entity: Entity;
  tasks: TaskItem[];
  backlinks: EntityLink[];
  decisions: Entity[];
  projects: Entity[];
  stakeholders: Entity[];
  entitiesByTitle: Map<string, Entity>;
  globalEditing: boolean;
  onPatchMeta: (metaPatch: Partial<EntityMeta>) => Promise<void>;
  onSaveBody: (nextBody: string) => Promise<void>;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onToggleCheckbox: (lineIdx: number, nextDone: boolean) => Promise<void>;
  onRefresh: () => void;
}

export function MeetingDetailView({
  entity,
  tasks,
  backlinks,
  decisions,
  projects,
  stakeholders,
  entitiesByTitle,
  globalEditing,
  onPatchMeta,
  onSaveBody,
  onToggleTask,
  onToggleCheckbox,
  onRefresh,
}: MeetingDetailViewProps) {
  const [activeSection, setActiveSection] = useState<MeetingSection>("summary");
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // Summary inline edit
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(entity.meta.summary || "");

  // Key Outcomes inline add
  const [newOutcome, setNewOutcome] = useState("");
  // Blockers inline add
  const [newBlocker, setNewBlocker] = useState("");

  // Action Item inline add
  const [addingTask, setAddingTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDue, setTaskDue] = useState("");

  // Decision inline add
  const [addingDecision, setAddingDecision] = useState(false);
  const [decTitle, setDecTitle] = useState("");
  const [decProjectId, setDecProjectId] = useState(entity.meta.projectId || "");
  const [decSummary, setDecSummary] = useState("");
  const [decError, setDecError] = useState("");

  // Risks & Dependencies inline add
  const [addingRisk, setAddingRisk] = useState(false);
  const [riskText, setRiskText] = useState("");
  const [riskImpact, setRiskImpact] = useState("");

  const [addingDep, setAddingDep] = useState(false);
  const [depText, setDepText] = useState("");
  const [depAffects, setDepAffects] = useState("");

  // More collapsible + Notes inline edit
  const [moreOpen, setMoreOpen] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(entity.body || "");

  // One-click promotion tracking
  const [promotedTasks, setPromotedTasks] = useState<
    Record<string, { id: string; title: string }>
  >({});
  const [promotedDecisions, setPromotedDecisions] = useState<
    Record<string, { id: string; title: string }>
  >({});

  const promoteToTask = async (
    key: string,
    titleText: string,
    priority: "high" | "medium" | "low" = "high"
  ) => {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: titleText,
        source_entity_id: entity.id,
        project_id: entity.meta.projectId || null,
        priority,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setPromotedTasks((prev) => ({
        ...prev,
        [key]: { id: data.task.id, title: data.task.title },
      }));
      onRefresh();
    }
  };

  const promoteToDecision = async (
    key: string,
    titleText: string,
    contextText: string
  ) => {
    const projectId = entity.meta.projectId || projects[0]?.id;
    if (!projectId) return;
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "decision",
        title: titleText,
        status: "proposed",
        meta: {
          date: entity.meta.date || new Date().toISOString().slice(0, 10),
          projectId,
          meetingId: entity.id,
          context: contextText,
        },
        body: `## Context\n${contextText}\n\nPromoted from [[${entity.title}]].\n`,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setPromotedDecisions((prev) => ({
        ...prev,
        [key]: { id: data.entity.id, title: data.entity.title },
      }));
      onRefresh();
    }
  };

  useEffect(() => {
    const sectionIds: MeetingSection[] = [
      "summary",
      "outcomes",
      "blockers",
      "actions",
      "decisions",
      "risks",
      "more",
    ];
    const els = sectionIds
      .map((s) => document.getElementById(`meeting-section-${s}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (els.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const sec = visible[0].target.getAttribute("data-section");
          if (sec) setActiveSection(sec as MeetingSection);
        }
      },
      { rootMargin: "-80px 0px -65% 0px", threshold: 0 }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (section: MeetingSection) => {
    setActiveSection(section);
    if (section === "more") setMoreOpen(true);
    document
      .getElementById(`meeting-section-${section}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const outcomes = entity.meta.keyOutcomes || [];
  const blockers = entity.meta.blockers || [];
  const risks = entity.meta.risks || [];
  const dependencies = entity.meta.dependencies || [];
  const workingAgreements = entity.meta.workingAgreements || [];
  const optionsDiscussed = entity.meta.optionsDiscussed || [];
  const traceabilityEntries = Object.entries(entity.meta.traceability || {});

  const handleSaveSummary = async () => {
    await onPatchMeta({ summary: summaryDraft.trim() });
    setEditingSummary(false);
  };

  const handleAddOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOutcome.trim()) return;
    await onPatchMeta({ keyOutcomes: [...outcomes, newOutcome.trim()] });
    setNewOutcome("");
  };

  const handleRemoveOutcome = async (idx: number) => {
    await onPatchMeta({
      keyOutcomes: outcomes.filter((_, i) => i !== idx),
    });
  };

  const handleAddBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlocker.trim()) return;
    await onPatchMeta({ blockers: [...blockers, newBlocker.trim()] });
    setNewBlocker("");
  };

  const handleRemoveBlocker = async (idx: number) => {
    await onPatchMeta({
      blockers: blockers.filter((_, i) => i !== idx),
    });
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: taskTitle.trim(),
        assignee: taskAssignee.trim(),
        due_date: taskDue,
        source_entity_id: entity.id,
        project_id: entity.meta.projectId || null,
      }),
    });
    if (res.ok) {
      setTaskTitle("");
      setTaskAssignee("");
      setTaskDue("");
      setAddingTask(false);
      onRefresh();
    }
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecError("");
    if (!decTitle.trim()) return;
    if (!decProjectId) {
      setDecError("Please select a project for this decision.");
      return;
    }
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "decision",
        title: decTitle.trim(),
        status: "proposed",
        meta: {
          date: entity.meta.date || new Date().toISOString().slice(0, 10),
          projectId: decProjectId,
          meetingId: entity.id,
          decision: decSummary.trim() || decTitle.trim(),
        },
        body: "",
      }),
    });
    if (res.ok) {
      setDecTitle("");
      setDecSummary("");
      setAddingDecision(false);
      onRefresh();
    } else {
      const err = await res.json().catch(() => null);
      setDecError(err?.error || "Failed to log decision.");
    }
  };

  const handleAddRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riskText.trim()) return;
    await onPatchMeta({
      risks: [...risks, { risk: riskText.trim(), impact: riskImpact.trim() }],
    });
    setRiskText("");
    setRiskImpact("");
    setAddingRisk(false);
  };

  const handleRemoveRisk = async (idx: number) => {
    await onPatchMeta({ risks: risks.filter((_, i) => i !== idx) });
  };

  const handleAddDep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depText.trim()) return;
    await onPatchMeta({
      dependencies: [
        ...dependencies,
        { dependency: depText.trim(), affects: depAffects.trim() },
      ],
    });
    setDepText("");
    setDepAffects("");
    setAddingDep(false);
  };

  const handleRemoveDep = async (idx: number) => {
    await onPatchMeta({
      dependencies: dependencies.filter((_, i) => i !== idx),
    });
  };

  const handleSaveNotes = async () => {
    await onSaveBody(notesDraft);
    setEditingNotes(false);
  };

  const isSummaryEditing = editingSummary || globalEditing;
  const isNotesEditing = editingNotes || globalEditing;

  const extraCount =
    workingAgreements.length +
    optionsDiscussed.length +
    traceabilityEntries.length +
    (entity.body.trim() ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Sticky Quick-Jump Bar */}
      <nav
        aria-label="Meeting sections"
        className="sticky top-0 z-10 -mx-1 px-1 py-2 bg-[var(--bg-app)]/90 backdrop-blur flex items-center justify-between gap-2 flex-wrap"
      >
        <div className="inline-flex flex-wrap rounded-lg border bg-[var(--bg-sidebar)] p-0.5">
          {(
            [
              ["summary", "Summary"],
              ["outcomes", `Outcomes (${outcomes.length})`],
              ["blockers", `Blockers (${blockers.length})`],
              ["actions", `Action Items (${tasks.length})`],
              ["decisions", `Decisions (${decisions.length})`],
              [
                "risks",
                `Risks & Deps (${risks.length + dependencies.length})`,
              ],
              ["more", `More (${extraCount})`],
            ] as Array<[MeetingSection, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => scrollToSection(k)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeSection === k
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setEmailModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-xs"
        >
          <Mail className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          Email Update
        </button>
      </nav>

      {emailModalOpen && (
        <MeetingEmailModal
          meeting={entity}
          tasks={tasks}
          stakeholders={stakeholders}
          onClose={() => setEmailModalOpen(false)}
        />
      )}

      {/* 1. Summary */}
      <section
        id="meeting-section-summary"
        data-section="summary"
        className="scroll-mt-14 space-y-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Summary
          </h2>
          {!globalEditing && (
            <button
              type="button"
              onClick={() => {
                if (editingSummary) {
                  void handleSaveSummary();
                } else {
                  setSummaryDraft(entity.meta.summary || "");
                  setEditingSummary(true);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              {editingSummary ? (
                <>
                  <Save className="w-3 h-3 text-indigo-500" />
                  Save
                </>
              ) : (
                <>
                  <Edit3 className="w-3 h-3" />
                  Edit
                </>
              )}
            </button>
          )}
        </div>
        <div className="rounded-xl border bg-[var(--bg-card)] p-4">
          {isSummaryEditing ? (
            <div className="space-y-2">
              <textarea
                rows={4}
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                placeholder="Write a concise executive summary of the meeting..."
                className="w-full rounded-lg border bg-[var(--bg-app)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              {editingSummary && !globalEditing && (
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSummary(false)}
                    className="px-2.5 py-1 text-xs rounded hover:bg-[var(--bg-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSummary}
                    className="px-3 py-1 text-xs rounded bg-indigo-600 text-white font-medium"
                  >
                    Save Summary
                  </button>
                </div>
              )}
            </div>
          ) : entity.meta.summary ? (
            <MarkdownView
              content={entity.meta.summary}
              entitiesByTitle={entitiesByTitle}
            />
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              No summary yet. Click Edit to add one.
            </p>
          )}
        </div>
      </section>

      {/* 2. Key Outcomes & 3. Blockers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Key Outcomes */}
        <section
          id="meeting-section-outcomes"
          data-section="outcomes"
          className="scroll-mt-14 space-y-2"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Key Outcomes ({outcomes.length})
          </h2>
          <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-3">
            {outcomes.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No key outcomes recorded.
              </p>
            ) : (
              <ul className="space-y-2">
                {outcomes.map((item, idx) => (
                  <li
                    key={idx}
                    className="group flex items-start justify-between gap-2 text-xs text-[var(--text-primary)]"
                  >
                    <span className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span>{item}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveOutcome(idx)}
                      title="Remove outcome"
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={handleAddOutcome} className="flex gap-2 pt-1">
              <input
                value={newOutcome}
                onChange={(e) => setNewOutcome(e.target.value)}
                placeholder="Add key outcome..."
                className="flex-1 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={!newOutcome.trim()}
                className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-sidebar)] hover:bg-[var(--bg-hover)] disabled:opacity-40 px-2.5 py-1.5 text-xs font-medium"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </form>
          </div>
        </section>

        {/* Blockers */}
        <section
          id="meeting-section-blockers"
          data-section="blockers"
          className="scroll-mt-14 space-y-2"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <AlertOctagon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Blockers ({blockers.length})
          </h2>
          <div className="rounded-xl border border-rose-500/20 bg-[var(--bg-card)] p-4 space-y-3">
            {blockers.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No blockers flagged.
              </p>
            ) : (
              <ul className="space-y-2">
                {blockers.map((item, idx) => {
                  const key = `blocker-${idx}`;
                  const promoted = promotedTasks[key];
                  return (
                    <li
                      key={idx}
                      className="group flex items-start justify-between gap-2 text-xs text-[var(--text-primary)]"
                    >
                      <span className="flex items-start gap-2 min-w-0">
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" />
                        <span>{item}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {promoted ? (
                          <Link
                            href="/tasks"
                            className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                          >
                            Task created →
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              promoteToTask(key, `Resolve blocker: ${item}`, "high")
                            }
                            className="opacity-0 group-hover:opacity-100 rounded border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] transition-opacity"
                          >
                            Promote → Task
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveBlocker(idx)}
                          title="Remove blocker"
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <form onSubmit={handleAddBlocker} className="flex gap-2 pt-1">
              <input
                value={newBlocker}
                onChange={(e) => setNewBlocker(e.target.value)}
                placeholder="Flag a blocker..."
                className="flex-1 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={!newBlocker.trim()}
                className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-sidebar)] hover:bg-[var(--bg-hover)] disabled:opacity-40 px-2.5 py-1.5 text-xs font-medium"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* 4. Action Items */}
      <section
        id="meeting-section-actions"
        data-section="actions"
        className="scroll-mt-14 space-y-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ListChecks className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Action Items ({tasks.length})
          </h2>
          <button
            type="button"
            onClick={() => setAddingTask((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="w-3 h-3" />
            Add Action Item
          </button>
        </div>

        {addingTask && (
          <form
            onSubmit={handleCreateTask}
            className="rounded-xl border bg-[var(--bg-card)] p-3 flex flex-wrap items-center gap-2"
          >
            <input
              autoFocus
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Action item..."
              className="flex-1 min-w-[200px] rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <input
              value={taskAssignee}
              onChange={(e) => setTaskAssignee(e.target.value)}
              placeholder="Owner"
              className="w-32 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
            >
              Save
            </button>
          </form>
        )}

        <div className="rounded-xl border bg-[var(--bg-card)] divide-y">
          {tasks.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No action items linked to this meeting yet.
            </p>
          ) : (
            tasks.map((t) => (
              <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => onToggleTask(t)}
                  className="h-4 w-4 rounded accent-indigo-500 cursor-pointer"
                />
                <span
                  className={`flex-1 text-xs ${
                    t.done
                      ? "line-through text-[var(--text-muted)]"
                      : "text-[var(--text-primary)]"
                  }`}
                >
                  {t.title}
                </span>
                <select
                  value={t.assignee}
                  onChange={async (e) => {
                    await fetch(`/api/tasks/${t.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ assignee: e.target.value }),
                    });
                    onRefresh();
                  }}
                  aria-label="Action item owner"
                  className="rounded border bg-[var(--bg-app)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                >
                  <option value="">Unassigned</option>
                  {stakeholders.map((s) => (
                    <option key={s.id} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                  {t.assignee &&
                    !stakeholders.some(
                      (s) =>
                        s.title.toLowerCase() === t.assignee.toLowerCase()
                    ) && <option value={t.assignee}>{t.assignee}</option>}
                </select>
                {t.due_date && (
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {t.due_date}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setEditingTask(t)}
                  title="Edit action item (date, owner, priority)"
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {editingTask && (
          <EditTaskModal
            task={editingTask}
            projects={projects}
            stakeholders={stakeholders}
            onClose={() => setEditingTask(null)}
            onSaved={onRefresh}
          />
        )}
      </section>

      {/* 5. Decisions */}
      <section
        id="meeting-section-decisions"
        data-section="decisions"
        className="scroll-mt-14 space-y-2"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <GitCommitHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Decisions ({decisions.length})
          </h2>
          <button
            type="button"
            onClick={() => setAddingDecision((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="w-3 h-3" />
            Log Decision
          </button>
        </div>

        {addingDecision && (
          <form
            onSubmit={handleCreateDecision}
            className="rounded-xl border bg-[var(--bg-card)] p-3 space-y-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                autoFocus
                required
                value={decTitle}
                onChange={(e) => setDecTitle(e.target.value)}
                placeholder="Decision title..."
                className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              />
              <select
                required
                value={decProjectId}
                onChange={(e) => {
                  setDecProjectId(e.target.value);
                  if (decError) setDecError("");
                }}
                className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
              >
                <option value="">Select Project (required)...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <input
              value={decSummary}
              onChange={(e) => setDecSummary(e.target.value)}
              placeholder="Decision summary / rationale (optional)..."
              className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
            {decError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {decError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingDecision(false)}
                className="px-2.5 py-1 text-xs rounded hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!decProjectId || !decTitle.trim()}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                Save Decision
              </button>
            </div>
          </form>
        )}

        <div className="rounded-xl border bg-[var(--bg-card)] divide-y">
          {decisions.length === 0 ? (
            <p className="p-4 text-xs text-[var(--text-muted)]">
              No decisions logged from this meeting yet.
            </p>
          ) : (
            decisions.map((d) => (
              <Link
                key={d.id}
                href={`/entity/${d.id}`}
                className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)]/40"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    {d.title}
                  </div>
                  {d.meta.decision && (
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      {d.meta.decision}
                    </p>
                  )}
                </div>
                <StatusBadge status={d.status} />
              </Link>
            ))
          )}
        </div>
      </section>

      {/* 6. Risks & Dependencies */}
      <section
        id="meeting-section-risks"
        data-section="risks"
        className="scroll-mt-14 space-y-2"
      >
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          Risks &amp; Dependencies ({risks.length + dependencies.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Risks */}
          <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase text-[var(--text-muted)] flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-500" />
                Risks ({risks.length})
              </span>
              <button
                type="button"
                onClick={() => setAddingRisk((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
            {addingRisk && (
              <form onSubmit={handleAddRisk} className="space-y-2">
                <input
                  autoFocus
                  required
                  value={riskText}
                  onChange={(e) => setRiskText(e.target.value)}
                  placeholder="Risk..."
                  className="w-full rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    value={riskImpact}
                    onChange={(e) => setRiskImpact(e.target.value)}
                    placeholder="Impact / mitigation..."
                    className="flex-1 rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded bg-amber-600 px-2.5 py-1 text-xs text-white"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}
            {risks.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No risks noted.</p>
            ) : (
              <ul className="space-y-2">
                {risks.map((r, idx) => {
                  const taskKey = `risk-task-${idx}`;
                  const decKey = `risk-dec-${idx}`;
                  const pTask = promotedTasks[taskKey];
                  const pDec = promotedDecisions[decKey];
                  const canCreateDec = Boolean(
                    entity.meta.projectId || projects[0]?.id
                  );
                  return (
                    <li
                      key={idx}
                      className="group flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[var(--text-primary)]">
                          {r.risk}
                        </span>
                        {r.impact && (
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Impact: {r.impact}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {pTask ? (
                          <Link
                            href="/tasks"
                            className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                          >
                            Task →
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              promoteToTask(
                                taskKey,
                                `Mitigate risk: ${r.risk}`,
                                "medium"
                              )
                            }
                            className="opacity-0 group-hover:opacity-100 rounded border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] transition-opacity"
                          >
                            → Task
                          </button>
                        )}
                        {pDec ? (
                          <Link
                            href={`/entity/${pDec.id}`}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                          >
                            Decision →
                          </Link>
                        ) : (
                          canCreateDec && (
                            <button
                              type="button"
                              onClick={() =>
                                promoteToDecision(
                                  decKey,
                                  `Decision on risk: ${r.risk}`,
                                  r.impact
                                    ? `${r.risk} (Impact: ${r.impact})`
                                    : r.risk
                                )
                              }
                              className="opacity-0 group-hover:opacity-100 rounded border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] transition-opacity"
                            >
                              → Decision
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveRisk(idx)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Dependencies */}
          <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase text-[var(--text-muted)] flex items-center gap-1">
                <Link2 className="w-3 h-3 text-sky-500" />
                Dependencies ({dependencies.length})
              </span>
              <button
                type="button"
                onClick={() => setAddingDep((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
            {addingDep && (
              <form onSubmit={handleAddDep} className="space-y-2">
                <input
                  autoFocus
                  required
                  value={depText}
                  onChange={(e) => setDepText(e.target.value)}
                  placeholder="Dependency..."
                  className="w-full rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    value={depAffects}
                    onChange={(e) => setDepAffects(e.target.value)}
                    placeholder="Affects..."
                    className="flex-1 rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded bg-sky-600 px-2.5 py-1 text-xs text-white"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}
            {dependencies.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No dependencies noted.
              </p>
            ) : (
              <ul className="space-y-2">
                {dependencies.map((d, idx) => (
                  <li
                    key={idx}
                    className="group flex items-start justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-[var(--text-primary)]">
                        {d.dependency}
                      </span>
                      {d.affects && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Affects: {d.affects}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDep(idx)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* 7. More (Collapsible: Working Agreements, Options, Traceability, Notes, Backlinks) */}
      <section
        id="meeting-section-more"
        data-section="more"
        className="scroll-mt-14 space-y-2"
      >
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          className="w-full flex items-center justify-between rounded-xl border bg-[var(--bg-sidebar)] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <span className="flex items-center gap-1.5">
            {moreOpen ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
            More Context, Notes &amp; Backlinks
          </span>
          <span className="text-[11px] font-normal normal-case">
            {workingAgreements.length} agreements · {optionsDiscussed.length}{" "}
            options · {backlinks.length} backlinks
          </span>
        </button>

        {moreOpen && (
          <div className="space-y-4 pt-1">
            {workingAgreements.length > 0 && (
              <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-2">
                <h3 className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  Working Agreements
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {workingAgreements.map((w, i) => (
                    <li key={i}>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] mr-1.5">
                        {w.id}
                      </span>
                      <span className="font-medium">{w.agreement}</span>
                      {w.notes && (
                        <span className="text-[var(--text-muted)]">
                          {" "}
                          — {w.notes}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {optionsDiscussed.length > 0 && (
              <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-2">
                <h3 className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  Options Discussed
                </h3>
                <div className="space-y-2 text-xs">
                  {optionsDiscussed.map((o, i) => {
                    const decKey = `option-dec-${i}`;
                    const pDec = promotedDecisions[decKey];
                    const canCreateDec = Boolean(
                      entity.meta.projectId || projects[0]?.id
                    );
                    return (
                      <div key={i} className="group rounded-lg border bg-[var(--bg-app)] p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-medium">{o.option}</div>
                          {pDec ? (
                            <Link
                              href={`/entity/${pDec.id}`}
                              className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 shrink-0"
                            >
                              Decision created →
                            </Link>
                          ) : (
                            canCreateDec && (
                              <button
                                type="button"
                                onClick={() =>
                                  promoteToDecision(
                                    decKey,
                                    o.option,
                                    [
                                      o.pros ? `Pros: ${o.pros}` : "",
                                      o.cons ? `Cons: ${o.cons}` : "",
                                      o.constraints
                                        ? `Constraints: ${o.constraints}`
                                        : "",
                                    ]
                                      .filter(Boolean)
                                      .join("\n")
                                  )
                                }
                                className="opacity-0 group-hover:opacity-100 rounded border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] shrink-0 transition-opacity"
                              >
                                Promote → Decision
                              </button>
                            )
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-1 space-y-0.5">
                          {o.pros && <div>Pros: {o.pros}</div>}
                          {o.cons && <div>Cons: {o.cons}</div>}
                          {o.constraints && <div>Constraints: {o.constraints}</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {traceabilityEntries.length > 0 && (
              <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-2">
                <h3 className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  Source &amp; Traceability
                  {entity.meta.sourceName ? ` (${entity.meta.sourceName})` : ""}
                </h3>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                  {traceabilityEntries.map(([k, v]) => (
                    <li key={k}>
                      <span className="font-mono font-medium text-[var(--text-primary)] mr-1.5">
                        {k}:
                      </span>
                      {v}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Freeform / Full Notes */}
            <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  Full / Additional Notes
                </h3>
                {!globalEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      if (editingNotes) {
                        void handleSaveNotes();
                      } else {
                        setNotesDraft(entity.body || "");
                        setEditingNotes(true);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    {editingNotes ? "Save" : "Edit"}
                  </button>
                )}
              </div>
              {isNotesEditing ? (
                <WikiEditor value={notesDraft} onChange={setNotesDraft} rows={8} />
              ) : entity.body ? (
                <MarkdownView
                  content={entity.body}
                  entitiesByTitle={entitiesByTitle}
                  onToggleCheckbox={onToggleCheckbox}
                />
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  No additional notes.
                </p>
              )}
            </div>

            <BacklinksPanel backlinks={backlinks} />
          </div>
        )}
      </section>
    </div>
  );
}
