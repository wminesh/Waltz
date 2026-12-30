"use client";

import React, { useMemo, useState } from "react";
import { WikiEditor } from "../WikiEditor";
import { MarkdownView } from "../MarkdownView";
import {
  PROJECT_UPDATE_TAGS,
  formatFieldLabel,
  formatFieldValue,
  sortProjectUpdates,
} from "@/lib/project-updates";
import type {
  Entity,
  ProjectUpdateEntry,
  ProjectUpdateTag,
} from "@/lib/types";
import { ArrowRight, Edit3, Plus, Trash2 } from "lucide-react";

type FilterMode = "all" | "update" | "movement";

const TAG_BADGE_STYLES: Record<string, string> = {
  progress:
    "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  milestone:
    "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20",
  blocker:
    "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  scope_change:
    "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
  "": "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
};

function getTagLabel(tag?: ProjectUpdateTag): string {
  return (
    PROJECT_UPDATE_TAGS.find((t) => t.value === (tag || ""))?.label || "Update"
  );
}

interface ProjectUpdatesSectionProps {
  entity: Entity;
  projects: Entity[];
  entitiesByTitle: Map<string, Entity>;
  onSaveUpdates: (nextUpdates: ProjectUpdateEntry[]) => Promise<void>;
}

export function ProjectUpdatesSection({
  entity,
  projects,
  entitiesByTitle,
  onSaveUpdates,
}: ProjectUpdatesSectionProps) {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [composing, setComposing] = useState(false);
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [draftDate, setDraftDate] = useState(todayIso);
  const [draftTag, setDraftTag] = useState<ProjectUpdateTag>("progress");
  const [draftBody, setDraftBody] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editTag, setEditTag] = useState<ProjectUpdateTag>("");
  const [editBody, setEditBody] = useState("");

  const projectsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const allEntries = useMemo(
    () => sortProjectUpdates(entity.meta.updates),
    [entity.meta.updates]
  );

  const updateCount = useMemo(
    () => allEntries.filter((e) => e.kind === "update").length,
    [allEntries]
  );
  const movementCount = useMemo(
    () => allEntries.filter((e) => e.kind === "movement").length,
    [allEntries]
  );

  const visibleEntries = useMemo(() => {
    if (filter === "all") return allEntries;
    return allEntries.filter((e) => e.kind === filter);
  }, [allEntries, filter]);

  const handleAddUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftBody.trim() || submitting) return;
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const newEntry: ProjectUpdateEntry = {
        id: `upd-${crypto.randomUUID().slice(0, 8)}`,
        kind: "update",
        date: draftDate || todayIso,
        created_at: nowIso,
        tag: draftTag,
        body: draftBody.trim(),
      };
      await onSaveUpdates([newEntry, ...allEntries]);
      setDraftBody("");
      setDraftDate(todayIso);
      setDraftTag("progress");
      setComposing(false);
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (entry: ProjectUpdateEntry) => {
    setEditingId(entry.id);
    setEditDate(entry.date || todayIso);
    setEditTag(entry.tag || "");
    setEditBody(entry.body || "");
  };

  const handleSaveEdit = async (entry: ProjectUpdateEntry) => {
    if (submitting) return;
    if (entry.kind === "update" && !editBody.trim()) return;
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const next = allEntries.map((item) => {
        if (item.id !== entry.id) return item;
        return {
          ...item,
          date: entry.kind === "update" ? editDate || item.date : item.date,
          tag: entry.kind === "update" ? editTag : item.tag,
          body: editBody.trim(),
          updated_at: nowIso,
        };
      });
      await onSaveUpdates(next);
      setEditingId(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const next = allEntries.filter((item) => item.id !== entryId);
      await onSaveUpdates(next);
      if (editingId === entryId) setEditingId(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="project-section-updates"
      data-section="updates"
      className="scroll-mt-14 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Updates &amp; Movements ({allEntries.length})
          </h2>
          {allEntries.length > 0 && (
            <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5 text-[11px]">
              {(
                [
                  ["all", `All (${allEntries.length})`],
                  ["update", `Updates (${updateCount})`],
                  ["movement", `Movements (${movementCount})`],
                ] as Array<[FilterMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilter(mode)}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    filter === mode
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setDraftDate(todayIso);
            setComposing((v) => !v);
          }}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <Plus className="w-3 h-3" />
          Add Update
        </button>
      </div>

      {composing && (
        <form
          onSubmit={handleAddUpdate}
          className="rounded-lg border bg-[var(--bg-card)] p-4 space-y-3 shadow-[var(--shadow-sm)]"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              aria-label="Update date"
              className="rounded-md border bg-[var(--bg-app)] px-2.5 py-1 text-xs font-mono"
            />
            <select
              value={draftTag}
              onChange={(e) => setDraftTag(e.target.value as ProjectUpdateTag)}
              aria-label="Update type"
              className="rounded-md border bg-[var(--bg-app)] px-2.5 py-1 text-xs"
            >
              {PROJECT_UPDATE_TAGS.map((t) => (
                <option key={t.value || "default"} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[var(--text-muted)]">
              Supports Markdown and [[wikilinks]]
            </span>
          </div>
          <WikiEditor
            value={draftBody}
            onChange={setDraftBody}
            rows={4}
            placeholder="Write a project update, milestone, blocker, or note (use [[Entity]] to link)..."
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposing(false)}
              className="px-2.5 py-1.5 text-xs rounded-md hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !draftBody.trim()}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Post Update"}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] divide-y">
        {visibleEntries.length === 0 ? (
          <p className="p-4 text-xs text-[var(--text-muted)]">
            {allEntries.length === 0
              ? "No updates or movements yet. Post an update or change Status, Horizon, or Quarter above to start tracking."
              : `No ${filter === "update" ? "manual updates" : "movements"} recorded yet.`}
          </p>
        ) : (
          visibleEntries.map((entry) => {
            const isEditing = editingId === entry.id;
            return (
              <div key={entry.id} className="group px-4 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                      {entry.date}
                    </span>
                    {entry.kind === "movement" ? (
                      <span className="rounded border border-slate-500/20 bg-slate-500/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        Movement
                      </span>
                    ) : (
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          TAG_BADGE_STYLES[entry.tag || ""] ||
                          TAG_BADGE_STYLES[""]
                        }`}
                      >
                        {getTagLabel(entry.tag)}
                      </span>
                    )}
                    {entry.updated_at && (
                      <span className="text-[10px] text-[var(--text-muted)]">
                        (edited)
                      </span>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => startEdit(entry)}
                        title={
                          entry.kind === "movement"
                            ? "Add or edit note"
                            : "Edit update"
                        }
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleDelete(entry.id)}
                        title="Delete entry"
                        className="p-1 rounded hover:bg-[var(--status-danger-soft)] text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {entry.kind === "movement" &&
                  entry.changes &&
                  entry.changes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.changes.map((c, idx) => (
                        <span
                          key={`${c.field}-${idx}`}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-inset)] border px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                        >
                          <span className="font-medium text-[var(--text-primary)]">
                            {formatFieldLabel(c.field)}:
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {formatFieldValue(c.field, c.from, projectsById)}
                          </span>
                          <ArrowRight className="w-3 h-3 text-[var(--text-muted)]" />
                          <span className="font-medium text-[var(--text-primary)]">
                            {formatFieldValue(c.field, c.to, projectsById)}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}

                {isEditing ? (
                  <div className="space-y-2 pt-1">
                    {entry.kind === "update" && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="rounded-md border bg-[var(--bg-app)] px-2 py-1 text-xs font-mono"
                        />
                        <select
                          value={editTag}
                          onChange={(e) =>
                            setEditTag(e.target.value as ProjectUpdateTag)
                          }
                          className="rounded-md border bg-[var(--bg-app)] px-2 py-1 text-xs"
                        >
                          {PROJECT_UPDATE_TAGS.map((t) => (
                            <option key={t.value || "default"} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <WikiEditor
                      value={editBody}
                      onChange={setEditBody}
                      rows={3}
                      placeholder={
                        entry.kind === "movement"
                          ? "Add context or reason for this movement (optional)..."
                          : "Edit update..."
                      }
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 text-xs rounded-md hover:bg-[var(--bg-hover)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={
                          submitting ||
                          (entry.kind === "update" && !editBody.trim())
                        }
                        onClick={() => void handleSaveEdit(entry)}
                        className="rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : entry.body ? (
                  <div className="text-sm">
                    <MarkdownView
                      content={entry.body}
                      entitiesByTitle={entitiesByTitle}
                    />
                  </div>
                ) : entry.kind === "movement" ? (
                  <button
                    type="button"
                    onClick={() => startEdit(entry)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:underline"
                  >
                    + Add note
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
