"use client";

import React from "react";
import { ENTITY_TYPE_CONFIG } from "@/components/EntityBadge";
import {
  ALL_GRAPH_TYPES,
  type ColorByMode,
  type SizeByMode,
} from "@/lib/graph-layout";
import type { EntityType } from "@/lib/types";
import { GitBranch, Inbox, RotateCcw, Search } from "lucide-react";

interface GraphToolbarProps {
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  onSearchSubmit: () => void;
  activeTypes: EntityType[];
  onToggleType: (t: EntityType, isolate: boolean) => void;
  tagFilter: string;
  availableTags: string[];
  onChangeTagFilter: (tag: string) => void;
  orphansOnly: boolean;
  orphanCount: number;
  onToggleOrphans: () => void;
  hasSelectedNode: boolean;
  focusMode: "off" | "1hop" | "2hop";
  onChangeFocusMode: (mode: "off" | "1hop" | "2hop") => void;
  colorBy: ColorByMode;
  onChangeColorBy: (mode: ColorByMode) => void;
  sizeBy: SizeByMode;
  onChangeSizeBy: (mode: SizeByMode) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

export function GraphToolbar({
  searchQuery,
  onChangeSearch,
  onSearchSubmit,
  activeTypes,
  onToggleType,
  tagFilter,
  availableTags,
  onChangeTagFilter,
  orphansOnly,
  orphanCount,
  onToggleOrphans,
  hasSelectedNode,
  focusMode,
  onChangeFocusMode,
  colorBy,
  onChangeColorBy,
  sizeBy,
  onChangeSizeBy,
  hasActiveFilters,
  onResetFilters,
}: GraphToolbarProps) {
  return (
    <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
      <div>
        <div className="flex items-center gap-2.5">
          <GitBranch className="w-5 h-5 text-[var(--accent-text)]" />
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Knowledge Graph
          </h1>
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Click a node for context, double-click to open, ⌘+Click a type pill to
          isolate.
        </p>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchQuery.trim()) {
                onSearchSubmit();
              }
            }}
            placeholder="Find node..."
            aria-label="Find node in graph"
            className="w-36 rounded-md border bg-[var(--bg-card)] pl-7 pr-2.5 py-1 text-xs placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
          />
        </div>

        {ALL_GRAPH_TYPES.map((t) => {
          const cfg = ENTITY_TYPE_CONFIG[t];
          const active = activeTypes.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={(e) => onToggleType(t, e.metaKey || e.ctrlKey)}
              title="Click to toggle · ⌘+Click to isolate"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity ${
                active ? "opacity-100 bg-[var(--bg-card)]" : "opacity-40"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: cfg.dotColor }}
              />
              {cfg.label}
            </button>
          );
        })}

        <select
          value={tagFilter}
          onChange={(e) => onChangeTagFilter(e.target.value)}
          className="rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs"
        >
          <option value="">All #tags</option>
          {availableTags.map((tag) => (
            <option key={tag} value={tag}>
              #{tag}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleOrphans}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
            orphansOnly
              ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300"
              : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
          }`}
        >
          <Inbox className="w-3.5 h-3.5" />
          Orphans only
          <span className="rounded-full bg-black/10 dark:bg-white/10 px-1.5 py-0.2 text-[10px]">
            {orphanCount}
          </span>
        </button>

        {hasSelectedNode && (
          <div className="inline-flex items-center rounded-lg border bg-[var(--bg-card)] p-0.5 text-[11px]">
            {(["off", "1hop", "2hop"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeFocusMode(m)}
                className={`px-2 py-0.5 rounded font-medium transition-colors ${
                  focusMode === m
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {m === "off" ? "All" : m === "1hop" ? "1-hop" : "2-hop"}
              </button>
            ))}
          </div>
        )}

        <select
          value={colorBy}
          onChange={(e) => onChangeColorBy(e.target.value as ColorByMode)}
          aria-label="Color nodes by"
          className="rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs"
        >
          <option value="type">Color: Type</option>
          <option value="status">Color: Status</option>
          <option value="horizon">Color: Horizon</option>
          <option value="staleness">Color: Staleness</option>
        </select>

        <select
          value={sizeBy}
          onChange={(e) => onChangeSizeBy(e.target.value as SizeByMode)}
          aria-label="Size nodes by"
          className="rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs"
        >
          <option value="degree">Size: Connections</option>
          <option value="tasks">Size: Open Tasks</option>
        </select>

        <button
          type="button"
          disabled={!hasActiveFilters}
          onClick={onResetFilters}
          title="Reset all filters"
          className={`inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium transition-opacity ${
            hasActiveFilters
              ? "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] opacity-100"
              : "text-[var(--text-muted)] opacity-35 cursor-default"
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>
    </div>
  );
}
