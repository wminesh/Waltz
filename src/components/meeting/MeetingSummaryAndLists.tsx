"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MarkdownView } from "../MarkdownView";
import type { Entity, EntityMeta } from "@/lib/types";
import {
  AlertOctagon,
  CheckCircle2,
  Edit3,
  FileText,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

interface MeetingSummaryAndListsProps {
  entity: Entity;
  entitiesByTitle: Map<string, Entity>;
  globalEditing: boolean;
  draftSummary: string;
  onChangeDraftSummary: (next: string) => void;
  onPatchMeta: (metaPatch: Partial<EntityMeta>) => Promise<void>;
  promotedTasks: Record<string, { id: string; title: string }>;
  onPromoteToTask: (
    key: string,
    titleText: string,
    priority?: "high" | "medium" | "low"
  ) => Promise<void>;
}

export function MeetingSummaryAndLists({
  entity,
  entitiesByTitle,
  globalEditing,
  draftSummary,
  onChangeDraftSummary,
  onPatchMeta,
  promotedTasks,
  onPromoteToTask,
}: MeetingSummaryAndListsProps) {
  const [editingSummary, setEditingSummary] = useState(false);
  const [inlineSummaryDraft, setInlineSummaryDraft] = useState(
    entity.meta.summary || ""
  );
  const [newOutcome, setNewOutcome] = useState("");
  const [newBlocker, setNewBlocker] = useState("");

  const outcomes = entity.meta.keyOutcomes || [];
  const blockers = entity.meta.blockers || [];

  const handleSaveSummary = async () => {
    await onPatchMeta({ summary: inlineSummaryDraft.trim() });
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

  const isSummaryEditing = editingSummary || globalEditing;
  const activeSummaryValue = globalEditing ? draftSummary : inlineSummaryDraft;

  return (
    <>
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
                  setInlineSummaryDraft(entity.meta.summary || "");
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
                value={activeSummaryValue}
                onChange={(e) => {
                  if (globalEditing) onChangeDraftSummary(e.target.value);
                  else setInlineSummaryDraft(e.target.value);
                }}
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
                    onClick={() => void handleSaveSummary()}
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
                    key={`${idx}-${item}`}
                    className="group flex items-start justify-between gap-2 text-xs text-[var(--text-primary)]"
                  >
                    <span className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span>{item}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveOutcome(idx)}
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
                  const key = `blocker:${item}`;
                  const promoted = promotedTasks[key];
                  return (
                    <li
                      key={`${idx}-${item}`}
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
                              void onPromoteToTask(
                                key,
                                `Resolve blocker: ${item}`,
                                "high"
                              )
                            }
                            className="opacity-0 group-hover:opacity-100 rounded border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] transition-opacity"
                          >
                            Promote → Task
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRemoveBlocker(idx)}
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
    </>
  );
}
