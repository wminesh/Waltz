"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Entity, EntityType } from "@/lib/types";
import { EntityTypeBadge } from "./EntityBadge";
import { useWorkspace } from "./ThemeProvider";
import { Plus } from "lucide-react";

interface WikiEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  onSubmitShortcut?: () => void;
}

// Note: Decisions require selecting a project, so inline creation omits "decision"
const CREATABLE_TYPES: Array<{ type: EntityType; label: string }> = [
  { type: "stakeholder", label: "Stakeholder" },
  { type: "project", label: "Project" },
  { type: "meeting", label: "Meeting" },
  { type: "note", label: "Note" },
];

export function WikiEditor({
  value,
  onChange,
  placeholder = "Write Markdown... Use [[ to link entities, # for tags, - [ ] for action items",
  rows = 6,
  className = "",
  onSubmitShortcut,
}: WikiEditorProps) {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [entities, setEntities] = useState<Entity[]>([]);
  const [tags, setTags] = useState<Array<{ tag: string; count: number }>>([]);
  const [trigger, setTrigger] = useState<{
    mode: "wiki" | "tag";
    start: number;
    query: string;
  } | null>(null);
  const [wikiTypeFilter, setWikiTypeFilter] = useState<EntityType | "all">(
    "all"
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities", { signal: controller.signal }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/meta", { signal: controller.signal }).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(([entData, metaData]) => {
        if (controller.signal.aborted) return;
        if (entData?.entities) setEntities(entData.entities);
        if (metaData?.tags) setTags(metaData.tags);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const detectTrigger = (text: string, cursor: number) => {
    const before = text.slice(0, cursor);
    const wikiMatch = /\[\[([^[\]\n]*)$/.exec(before);
    if (wikiMatch) {
      setTrigger({
        mode: "wiki",
        start: before.length - wikiMatch[0].length,
        query: wikiMatch[1],
      });
      setActiveIndex(0);
      setCreateError("");
      return;
    }

    const tagMatch = /(?:^|[\s(])#([a-zA-Z0-9_-]*)$/.exec(before);
    if (tagMatch) {
      setTrigger({
        mode: "tag",
        start: before.length - tagMatch[1].length - 1,
        query: tagMatch[1],
      });
      setActiveIndex(0);
      setCreateError("");
      return;
    }

    setTrigger(null);
    setWikiTypeFilter("all");
    setCreateError("");
  };

  const insertReplacement = (replacement: string) => {
    if (!trigger || !textareaRef.current) return;
    const cursor = textareaRef.current.selectionStart;
    const before = value.slice(0, trigger.start);
    const after = value.slice(cursor);
    const next = `${before}${replacement}${after}`;
    onChange(next);
    setTrigger(null);
    setWikiTypeFilter("all");
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        const pos = before.length + replacement.length;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(pos, pos);
      }
    });
  };

  const handleCreateInline = async (type: EntityType) => {
    if (!trigger || !trigger.query.trim() || creating) return;
    setCreating(true);
    setCreateError("");
    try {
      const res = await fetch("/api/entities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          title: trigger.query.trim(),
          body: "",
        }),
      });
      if (res.ok) {
        const { entity } = await res.json();
        setEntities((prev) => [entity, ...prev]);
        insertReplacement(`[[${entity.title}]] `);
        triggerRefresh();
      } else {
        const err = await res.json().catch(() => null);
        setCreateError(err?.error || "Could not create entity.");
      }
    } catch {
      setCreateError("Network error while creating entity.");
    } finally {
      setCreating(false);
    }
  };

  const filteredEntities =
    trigger?.mode === "wiki"
      ? entities
          .filter((e) => {
            if (wikiTypeFilter !== "all" && e.type !== wikiTypeFilter) {
              return false;
            }
            return e.title.toLowerCase().includes(trigger.query.toLowerCase());
          })
          .slice(0, 8)
      : [];

  const filteredTags =
    trigger?.mode === "tag"
      ? tags
          .filter((t) =>
            t.tag.toLowerCase().includes(trigger.query.toLowerCase())
          )
          .slice(0, 6)
      : [];

  const showInlineCreate =
    trigger?.mode === "wiki" &&
    trigger.query.trim().length > 0 &&
    !entities.some(
      (e) => e.title.toLowerCase() === trigger.query.trim().toLowerCase()
    );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && onSubmitShortcut) {
      e.preventDefault();
      onSubmitShortcut();
      return;
    }

    if (!trigger) return;

    if (e.key === "Escape") {
      e.preventDefault();
      setTrigger(null);
      setWikiTypeFilter("all");
      return;
    }

    if (trigger.mode === "wiki" && filteredEntities.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % filteredEntities.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex(
          (i) => (i - 1 + filteredEntities.length) % filteredEntities.length
        );
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const selected = filteredEntities[activeIndex];
        if (selected) insertReplacement(`[[${selected.title}]] `);
      }
    } else if (trigger.mode === "tag" && filteredTags.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % filteredTags.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex(
          (i) => (i - 1 + filteredTags.length) % filteredTags.length
        );
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const selected = filteredTags[activeIndex];
        if (selected) insertReplacement(`#${selected.tag} `);
      }
    }
  };

  return (
    <div className="relative">
      <textarea
        ref={textareaRef}
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          detectTrigger(e.target.value, e.target.selectionStart);
        }}
        onClick={(e) =>
          detectTrigger(e.currentTarget.value, e.currentTarget.selectionStart)
        }
        onKeyDown={handleKeyDown}
        className={`w-full rounded-md border bg-[var(--bg-card)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] placeholder:opacity-100 focus:outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-soft)] font-mono ${className}`}
      />

      {trigger && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-w-md rounded-lg border bg-[var(--bg-elevated)] shadow-xl overflow-hidden">
          {trigger.mode === "wiki" && (
            <div>
              {/* Type filter tabs */}
              <div className="border-b bg-[var(--bg-sidebar)] px-2 pt-2 pb-1.5 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Link existing entity
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      ["all", "All"],
                      ["project", "Projects"],
                      ["stakeholder", "People"],
                      ["meeting", "Meetings"],
                      ["decision", "Decisions"],
                      ["note", "Notes"],
                      ["capture", "Inbox"],
                    ] as Array<[EntityType | "all", string]>
                  ).map(([typeKey, label]) => (
                    <button
                      key={typeKey}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setWikiTypeFilter(typeKey);
                        setActiveIndex(0);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        wikiTypeFilter === typeKey
                          ? "bg-[var(--bg-card)] text-[var(--text-primary)] border shadow-xs"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredEntities.length > 0 ? (
                <div className="p-1 max-h-56 overflow-y-auto">
                  {filteredEntities.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertReplacement(`[[${item.title}]] `)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs rounded-md transition-colors ${
                        idx === activeIndex
                          ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                          : "hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <EntityTypeBadge type={item.type} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-2 text-xs text-[var(--text-muted)]">
                  No matching entities
                  {wikiTypeFilter !== "all" ? ` in ${wikiTypeFilter}` : ""}.
                </div>
              )}

              {showInlineCreate && (
                <div className="border-t p-1.5 bg-[var(--bg-sidebar)]">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    + Create &ldquo;{trigger.query.trim()}&rdquo; as
                  </div>
                  <div className="flex flex-wrap gap-1 px-1.5 pb-1">
                    {CREATABLE_TYPES.map((ct) => (
                      <button
                        key={ct.type}
                        type="button"
                        disabled={creating}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleCreateInline(ct.type)}
                        className="inline-flex items-center gap-1 rounded-md border bg-[var(--bg-card)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <Plus className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                        {ct.label}
                      </button>
                    ))}
                  </div>
                  {createError && (
                    <p className="px-2 pb-1 text-[11px] text-rose-500">
                      {createError}
                    </p>
                  )}
                </div>
              )}

              {filteredEntities.length === 0 && !showInlineCreate && (
                <div className="px-3 py-2 text-xs text-[var(--text-muted)]">
                  Type to search or create an entity...
                </div>
              )}
            </div>
          )}

          {trigger.mode === "tag" && (
            <div className="p-1">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Tags
              </div>
              {filteredTags.length > 0 ? (
                filteredTags.map((t, idx) => (
                  <button
                    key={t.tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertReplacement(`#${t.tag} `)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left text-xs rounded-md ${
                      idx === activeIndex
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                    }`}
                  >
                    <span>#{t.tag}</span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {t.count}
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-2.5 py-1.5 text-xs text-[var(--text-muted)]">
                  Press Space to create #{trigger.query}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
