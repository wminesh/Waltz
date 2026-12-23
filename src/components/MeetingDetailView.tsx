"use client";

import React, { useEffect, useState } from "react";
import { MeetingEmailModal } from "./MeetingEmailModal";
import { MeetingSummaryAndLists } from "./meeting/MeetingSummaryAndLists";
import { MeetingActionsAndDecisions } from "./meeting/MeetingActionsAndDecisions";
import { MeetingRisksAndMore } from "./meeting/MeetingRisksAndMore";
import type { Entity, EntityLink, EntityMeta, TaskItem } from "@/lib/types";
import { Mail } from "lucide-react";

type MeetingSection =
  | "summary"
  | "outcomes"
  | "blockers"
  | "actions"
  | "decisions"
  | "risks"
  | "more";

const MEETING_SECTIONS: MeetingSection[] = [
  "summary",
  "outcomes",
  "blockers",
  "actions",
  "decisions",
  "risks",
  "more",
];

interface MeetingDetailViewProps {
  entity: Entity;
  tasks: TaskItem[];
  backlinks: EntityLink[];
  decisions: Entity[];
  projects: Entity[];
  stakeholders: Entity[];
  entitiesByTitle: Map<string, Entity>;
  globalEditing: boolean;
  draftSummary: string;
  draftBody: string;
  onChangeDraftSummary: (next: string) => void;
  onChangeDraftBody: (next: string) => void;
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
  draftSummary,
  draftBody,
  onChangeDraftSummary,
  onChangeDraftBody,
  onPatchMeta,
  onSaveBody,
  onToggleTask,
  onToggleCheckbox,
  onRefresh,
}: MeetingDetailViewProps) {
  const [activeSection, setActiveSection] = useState<MeetingSection>("summary");
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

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
    const els = MEETING_SECTIONS.map((s) =>
      document.getElementById(`meeting-section-${s}`)
    ).filter((el): el is HTMLElement => Boolean(el));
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
  const extraCount =
    (entity.meta.workingAgreements?.length || 0) +
    (entity.meta.optionsDiscussed?.length || 0) +
    Object.keys(entity.meta.traceability || {}).length +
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
              ["risks", `Risks & Deps (${risks.length + dependencies.length})`],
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

      <MeetingSummaryAndLists
        entity={entity}
        entitiesByTitle={entitiesByTitle}
        globalEditing={globalEditing}
        draftSummary={draftSummary}
        onChangeDraftSummary={onChangeDraftSummary}
        onPatchMeta={onPatchMeta}
        promotedTasks={promotedTasks}
        onPromoteToTask={promoteToTask}
      />

      <MeetingActionsAndDecisions
        entity={entity}
        tasks={tasks}
        decisions={decisions}
        projects={projects}
        stakeholders={stakeholders}
        onToggleTask={onToggleTask}
        onRefresh={onRefresh}
      />

      <MeetingRisksAndMore
        entity={entity}
        backlinks={backlinks}
        projects={projects}
        entitiesByTitle={entitiesByTitle}
        globalEditing={globalEditing}
        draftBody={draftBody}
        onChangeDraftBody={onChangeDraftBody}
        moreOpen={moreOpen}
        onToggleMore={() => setMoreOpen((o) => !o)}
        onPatchMeta={onPatchMeta}
        onSaveBody={onSaveBody}
        onToggleCheckbox={onToggleCheckbox}
        promotedTasks={promotedTasks}
        promotedDecisions={promotedDecisions}
        onPromoteToTask={promoteToTask}
        onPromoteToDecision={promoteToDecision}
      />
    </div>
  );
}
