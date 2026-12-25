"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useState } from "react";
import Link from "next/link";
import { MarkdownView } from "../MarkdownView";
import { WikiEditor } from "../WikiEditor";
import { BacklinksPanel } from "../BacklinksPanel";
import type { Entity, EntityLink, EntityMeta } from "@/lib/types";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Link2,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";

interface MeetingRisksAndMoreProps {
  entity: Entity;
  backlinks: EntityLink[];
  projects: Entity[];
  entitiesByTitle: Map<string, Entity>;
  globalEditing: boolean;
  draftBody: string;
  onChangeDraftBody: (next: string) => void;
  moreOpen: boolean;
  onToggleMore: () => void;
  onPatchMeta: (metaPatch: Partial<EntityMeta>) => Promise<void>;
  onSaveBody: (nextBody: string) => Promise<void>;
  onToggleCheckbox: (lineIdx: number, nextDone: boolean) => Promise<void>;
  promotedTasks: Record<string, { id: string; title: string }>;
  promotedDecisions: Record<string, { id: string; title: string }>;
  onPromoteToTask: (
    key: string,
    titleText: string,
    priority?: "high" | "medium" | "low"
  ) => Promise<void>;
  onPromoteToDecision: (
    key: string,
    titleText: string,
    contextText: string
  ) => Promise<void>;
}

export function MeetingRisksAndMore({
  entity,
  backlinks,
  projects,
  entitiesByTitle,
  globalEditing,
  draftBody,
  onChangeDraftBody,
  moreOpen,
  onToggleMore,
  onPatchMeta,
  onSaveBody,
  onToggleCheckbox,
  promotedTasks,
  promotedDecisions,
  onPromoteToTask,
  onPromoteToDecision,
}: MeetingRisksAndMoreProps) {
  const [addingRisk, setAddingRisk] = useState(false);
  const [riskText, setRiskText] = useState("");
  const [riskImpact, setRiskImpact] = useState("");

  const [addingDep, setAddingDep] = useState(false);
  const [depText, setDepText] = useState("");
  const [depAffects, setDepAffects] = useState("");

  const [editingNotes, setEditingNotes] = useState(false);
  const [inlineNotesDraft, setInlineNotesDraft] = useState(entity.body || "");

  const risks = entity.meta.risks || [];
  const dependencies = entity.meta.dependencies || [];
  const workingAgreements = entity.meta.workingAgreements || [];
  const optionsDiscussed = entity.meta.optionsDiscussed || [];
  const traceabilityEntries = Object.entries(entity.meta.traceability || {});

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
    await onSaveBody(inlineNotesDraft);
    setEditingNotes(false);
  };

  const isNotesEditing = editingNotes || globalEditing;
  const activeNotesValue = globalEditing ? draftBody : inlineNotesDraft;
  const canCreateDec = Boolean(entity.meta.projectId || projects[0]?.id);

  return (
    <>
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
                  const taskKey = `risk-task:${r.risk}`;
                  const decKey = `risk-dec:${r.risk}`;
                  const pTask = promotedTasks[taskKey];
                  const pDec = promotedDecisions[decKey];
                  return (
                    <li
                      key={`${idx}-${r.risk}`}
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
                              void onPromoteToTask(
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
                            href={entityHref(pDec.id)}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                          >
                            Decision →
                          </Link>
                        ) : (
                          canCreateDec && (
                            <button
                              type="button"
                              onClick={() =>
                                void onPromoteToDecision(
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
                          onClick={() => void handleRemoveRisk(idx)}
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
                    key={`${idx}-${d.dependency}`}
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
                      onClick={() => void handleRemoveDep(idx)}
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

      {/* 7. More */}
      <section
        id="meeting-section-more"
        data-section="more"
        className="scroll-mt-14 space-y-2"
      >
        <button
          type="button"
          onClick={onToggleMore}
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

        {(moreOpen || globalEditing) && (
          <div className="space-y-4 pt-1">
            {workingAgreements.length > 0 && (
              <div className="rounded-xl border bg-[var(--bg-card)] p-4 space-y-2">
                <h3 className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  Working Agreements
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {workingAgreements.map((w, i) => (
                    <li key={`${w.id}-${i}`}>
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
                    const decKey = `option-dec:${o.option}`;
                    const pDec = promotedDecisions[decKey];
                    return (
                      <div
                        key={`${i}-${o.option}`}
                        className="group rounded-lg border bg-[var(--bg-app)] p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-medium">{o.option}</div>
                          {pDec ? (
                            <Link
                              href={entityHref(pDec.id)}
                              className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 shrink-0"
                            >
                              Decision created →
                            </Link>
                          ) : (
                            canCreateDec && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onPromoteToDecision(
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
                          {o.constraints && (
                            <div>Constraints: {o.constraints}</div>
                          )}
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
                        setInlineNotesDraft(entity.body || "");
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
                <WikiEditor
                  value={activeNotesValue}
                  onChange={(next) => {
                    if (globalEditing) onChangeDraftBody(next);
                    else setInlineNotesDraft(next);
                  }}
                  rows={8}
                />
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
    </>
  );
}
