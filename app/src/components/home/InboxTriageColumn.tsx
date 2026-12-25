"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { WikiEditor } from "../WikiEditor";
import { MarkdownView } from "../MarkdownView";
import { EntityTypeBadge, StatusBadge } from "../EntityBadge";
import type { Entity, EntityType } from "@/lib/types";
import {
  Archive,
  ArrowRightLeft,
  Check,
  CheckSquare,
  Edit3,
  Inbox as InboxIcon,
  Trash2,
} from "lucide-react";

type FilterTab = "unprocessed" | "all" | "archived";

interface InboxTriageColumnProps {
  captures: Entity[];
  entitiesByTitle: Map<string, Entity>;
  onStatusChange: (id: string, status: string) => Promise<void>;
  onConvert: (id: string, targetType: EntityType) => Promise<void>;
  onAddTask: (entity: Entity) => Promise<void>;
  onConvertToTask: (entity: Entity) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSaveEdit: (id: string, title: string, body: string) => Promise<void>;
  onToggleCheckbox: (
    entity: Entity,
    lineIndex: number,
    nextDone: boolean
  ) => Promise<void>;
}

export function InboxTriageColumn({
  captures,
  entitiesByTitle,
  onStatusChange,
  onConvert,
  onAddTask,
  onConvertToTask,
  onDelete,
  onSaveEdit,
  onToggleCheckbox,
}: InboxTriageColumnProps) {
  const [tab, setTab] = useState<FilterTab>("unprocessed");
  const [tagFilter, setTagFilter] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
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

  const visibleCaptures = captures.filter((c) => {
    if (tab === "unprocessed" && c.status !== "unprocessed") return false;
    if (tab === "archived" && c.status !== "archived") return false;
    if (tagFilter && !(c.tags || []).includes(tagFilter)) return false;
    return true;
  });

  return (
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
                      href={entityHref(item.id)}
                      className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors truncate"
                    >
                      {item.title}
                    </Link>
                  </div>

                  {/* Quick Triage Actions */}
                  <div className="flex items-center gap-0.5 opacity-85 group-hover:opacity-100 shrink-0">
                    <button
                      type="button"
                      title="Add task from note"
                      onClick={() => void onAddTask(item)}
                      className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--accent-text)] transition-colors"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                    </button>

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
                                  void onConvert(item.id, t);
                                }}
                                className="w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                              >
                                {lbl}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setConvertMenuId(null);
                                void onConvertToTask(item);
                              }}
                              className="w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              To Task
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {item.status !== "processed" && (
                      <button
                        type="button"
                        title="Mark processed"
                        onClick={() =>
                          void onStatusChange(item.id, "processed")
                        }
                        className="p-1.5 rounded hover:bg-[var(--status-success-soft)] text-[var(--text-muted)] hover:text-[var(--status-success)] transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {item.status !== "archived" && (
                      <button
                        type="button"
                        title="Archive"
                        onClick={() => void onStatusChange(item.id, "archived")}
                        className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      title="Delete"
                      onClick={() => void onDelete(item.id)}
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
                        onClick={async () => {
                          await onSaveEdit(item.id, editTitle, editBody);
                          setEditingId(null);
                        }}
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
                      void onToggleCheckbox(item, lineIdx, nextDone)
                    }
                  />
                )}

                <div className="mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span
                    className="font-mono tabular-nums text-[10px]"
                    suppressHydrationWarning
                  >
                    Updated {item.updated_at.slice(0, 10)}
                  </span>
                  <Link
                    href={entityHref(item.id)}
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
  );
}
