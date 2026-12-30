"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { EntityTypeBadge } from "@/components/EntityBadge";
import {
  clearActivityLog,
  getOrCreateSessionMeta,
  readActivityEntries,
  subscribeActivityLog,
  type ActivityAction,
  type ActivityElementType,
  type ActivityEntry,
} from "@/lib/activity-log";
import type { EntityType } from "@/lib/types";
import {
  CheckSquare,
  FileJson,
  GitMerge,
  History,
  Search,
  Trash2,
} from "lucide-react";

type ScopeTab = "session" | "all";
type TypeFilter =
  | "all"
  | "task"
  | "project"
  | "meeting"
  | "decision"
  | "stakeholder"
  | "notes"
  | "bulk";

const EMPTY_ENTRIES: ActivityEntry[] = [];
function getEmptySnapshot(): ActivityEntry[] {
  return EMPTY_ENTRIES;
}

const ACTION_BADGE_STYLES: Record<ActivityAction, string> = {
  created:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  updated:
    "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  completed:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  reopened:
    "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  deleted:
    "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  purged:
    "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  restored:
    "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
  imported:
    "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
  merged:
    "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
};

const ENTITY_TYPES = new Set<string>([
  "capture",
  "project",
  "meeting",
  "decision",
  "stakeholder",
  "note",
]);

function renderElementBadge(elementType: ActivityElementType) {
  if (ENTITY_TYPES.has(elementType)) {
    return <EntityTypeBadge type={elementType as EntityType} />;
  }
  if (elementType === "task") {
    return (
      <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/25">
        <CheckSquare className="w-2.5 h-2.5" />
        task
      </span>
    );
  }
  if (elementType === "import") {
    return (
      <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/25">
        <FileJson className="w-2.5 h-2.5" />
        import
      </span>
    );
  }
  if (elementType === "merge") {
    return (
      <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/25">
        <GitMerge className="w-2.5 h-2.5" />
        merge
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] bg-[var(--bg-inset)] text-[var(--text-secondary)]">
      {elementType}
    </span>
  );
}

function matchesTypeFilter(
  elementType: ActivityElementType,
  filter: TypeFilter
): boolean {
  if (filter === "all") return true;
  if (filter === "notes") {
    return elementType === "capture" || elementType === "note";
  }
  if (filter === "bulk") {
    return elementType === "import" || elementType === "merge";
  }
  return elementType === filter;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ActivityPage() {
  const entries = useSyncExternalStore(
    subscribeActivityLog,
    readActivityEntries,
    getEmptySnapshot
  );

  const [scope, setScope] = useState<ScopeTab>("session");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");

  const currentSessionId = useMemo(
    () => (entries.length > 0 ? getOrCreateSessionMeta().sessionId : ""),
    [entries.length]
  );

  const sessionCount = useMemo(
    () =>
      currentSessionId
        ? entries.filter((e) => e.sessionId === currentSessionId).length
        : 0,
    [entries, currentSessionId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (scope === "session" && e.sessionId !== currentSessionId) return false;
      if (!matchesTypeFilter(e.elementType, typeFilter)) return false;
      if (q) {
        const hay = [
          e.targetTitle,
          e.elementType,
          e.action,
          ...e.details.map((d) => d.summary),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, scope, currentSessionId, typeFilter, search]);

  const groupedByDaySession = useMemo(() => {
    const groups: Array<{
      key: string;
      dayLabel: string;
      sessionId: string;
      sessionStartedAt: string;
      isCurrent: boolean;
      items: ActivityEntry[];
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();

    for (const item of filtered) {
      const day = item.timestamp.slice(0, 10);
      const key = `${day}::${item.sessionId}`;
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          dayLabel: formatDayLabel(item.timestamp),
          sessionId: item.sessionId,
          sessionStartedAt: item.sessionStartedAt,
          isCurrent: item.sessionId === currentSessionId,
          items: [],
        };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(item);
    }
    return groups;
  }, [filtered, currentSessionId]);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Session Activity
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {filtered.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Detailed changelog of creations, edits, completions, imports, and
            deletions (last 200 changes).
          </p>
        </div>

        {entries.length > 0 && (
          <div className="flex items-center gap-2">
            {scope === "session" && sessionCount > 0 && (
              <button
                type="button"
                onClick={() => clearActivityLog("session")}
                className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Session
              </button>
            )}
            <button
              type="button"
              onClick={() => clearActivityLog("all")}
              className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--status-danger-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-danger)] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5">
          <button
            type="button"
            onClick={() => setScope("session")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
              scope === "session"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>Current Session</span>
            <span className="font-mono tabular-nums text-[10px] text-[var(--text-muted)]">
              {sessionCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setScope("all")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
              scope === "all"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>All History</span>
            <span className="font-mono tabular-nums text-[10px] text-[var(--text-muted)]">
              {entries.length}
            </span>
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter changes..."
            className="w-full rounded-md border bg-[var(--bg-card)] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[var(--border-strong)]"
          />
        </div>
      </div>

      {/* Element Type Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {(
          [
            ["all", "All"],
            ["task", "Tasks"],
            ["project", "Projects"],
            ["meeting", "Meetings"],
            ["decision", "Decisions"],
            ["stakeholder", "Stakeholders"],
            ["notes", "Notes / Captures"],
            ["bulk", "Imports / Merges"],
          ] as Array<[TypeFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTypeFilter(key)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              typeFilter === key
                ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Timeline */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-[var(--bg-card)]/50 p-10 text-center space-y-1.5">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No changes recorded{" "}
            {scope === "session" ? "in this session yet" : "yet"}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Create, edit, complete, or import items anywhere in Waltz and
            changes will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDaySession.map((group) => (
            <section key={group.key} className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 font-mono text-[11px] font-medium text-[var(--text-muted)]">
                  <span>{group.dayLabel}</span>
                  <span>·</span>
                  <span>
                    Session started {formatTime(group.sessionStartedAt)}
                  </span>
                  {group.isCurrent && (
                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--accent-text)]">
                      Current
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  {group.items.length}{" "}
                  {group.items.length === 1 ? "change" : "changes"}
                </span>
              </div>

              <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] divide-y">
                {group.items.map((item) => {
                  const isNavigable =
                    Boolean(item.href) &&
                    item.action !== "deleted" &&
                    item.action !== "purged";
                  return (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex items-start justify-between gap-3 flex-wrap"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          {renderElementBadge(item.elementType)}
                          <span
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.05em] ${ACTION_BADGE_STYLES[item.action]}`}
                          >
                            {item.action}
                          </span>
                          {isNavigable ? (
                            <Link
                              href={item.href!}
                              className="text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline truncate"
                            >
                              {item.targetTitle}
                            </Link>
                          ) : (
                            <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                              {item.targetTitle}
                            </span>
                          )}
                        </div>

                        {item.details.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.details.map((d, idx) => (
                              <span
                                key={`${d.field}-${idx}`}
                                className="rounded border bg-[var(--bg-inset)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                              >
                                {d.summary}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] shrink-0 pt-0.5">
                        {formatTime(item.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
