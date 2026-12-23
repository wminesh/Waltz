"use client";

import React, { useState } from "react";
import type { Entity } from "@/lib/types";
import { ArrowLeftRight, GitMerge } from "lucide-react";

interface EntityMergePanelProps {
  heading: string;
  description: string;
  entityNoun: string;
  endpoint: string;
  items: Entity[];
  formatOptionLabel?: (entity: Entity) => string;
  onMerged: (summaryMessage: string) => void;
  onClose: () => void;
}

/**
 * Shared duplicate-entity merge form used by Projects and Stakeholders pages.
 */
export function EntityMergePanel({
  heading,
  description,
  entityNoun,
  endpoint,
  items,
  formatOptionLabel,
  onMerged,
  onClose,
}: EntityMergePanelProps) {
  const [sourceId, setSourceId] = useState(
    items.length >= 2 ? items[1].id : ""
  );
  const [targetId, setTargetId] = useState(
    items.length >= 2 ? items[0].id : ""
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const labelFor = (item: Entity) =>
    formatOptionLabel ? formatOptionLabel(item) : item.title;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!sourceId || !targetId || sourceId === targetId) {
      setError(`Select two different ${entityNoun}s to merge.`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, targetId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Failed to merge ${entityNoun}s.`);
        return;
      }
      const r = data.result;
      onMerged(
        `Merged "${r.sourceTitle}" into "${r.target.title}" (${r.tasksReassigned} task(s), ${r.entitiesUpdated} linked record(s) updated).`
      );
    } catch {
      setError(`Network error while merging ${entityNoun}s.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
    >
      <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {heading}
      </div>
      <div className="p-4 space-y-3">
        <p className="text-xs text-[var(--text-secondary)]">{description}</p>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--text-muted)]">
              Merge from (will be removed)
            </label>
            <select
              required
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            >
              <option value="">Select duplicate {entityNoun}...</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {labelFor(item)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            title="Swap source and target"
            onClick={() => {
              setSourceId(targetId);
              setTargetId(sourceId);
            }}
            className="p-1.5 rounded-md border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] self-end justify-self-center"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--text-muted)]">
              Into (keep this {entityNoun})
            </label>
            <select
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            >
              <option value="">Select target {entityNoun}...</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {labelFor(item)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !sourceId || !targetId || sourceId === targetId}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[var(--accent-fg)] font-medium shadow-[var(--shadow-sm)]"
          >
            <GitMerge className="w-3.5 h-3.5" />
            {busy ? "Merging..." : `Merge ${entityNoun}s`}
          </button>
        </div>
      </div>
    </form>
  );
}
