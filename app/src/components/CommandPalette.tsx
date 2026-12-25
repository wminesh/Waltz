"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useModals, useWorkspace } from "./ThemeProvider";
import { downloadStaticExport } from "@/lib/static-api";
import { entityHref, isStaticMode } from "@/lib/static-mode";
import { EntityTypeBadge } from "./EntityBadge";
import { cleanTaskTitle } from "@/lib/parser";
import type { EntityType, SearchResult, TaskItem } from "@/lib/types";
import {
  CheckSquare,
  ClipboardPaste,
  Download,
  FileJson,
  FilePlus2,
  FolderPlus,
  GitCommitHorizontal,
  Search,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";

type PaletteFilter = EntityType | "task" | "";

type NavItem =
  | { kind: "entity"; item: SearchResult }
  | { kind: "task"; item: TaskItem };

export function CommandPalette() {
  const {
    cmdOpen,
    setCmdOpen,
    setQuickCaptureOpen,
    setImportMeetingOpen,
    setImportJsonOpen,
  } = useModals();
  const { triggerRefresh } = useWorkspace();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [typeFilter, setTypeFilter] = useState<PaletteFilter>("");
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (!cmdOpen) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        if (typeFilter) params.set("type", typeFilter);
        const res = await fetch(`/api/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok && !controller.signal.aborted) {
          const data = await res.json();
          setResults(data.results || []);
          setTasks(data.tasks || []);
          setActiveIndex(0);
        }
      } catch {
        // Ignore aborted search requests
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 100);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [cmdOpen, query, typeFilter]);

  const navItems: NavItem[] = useMemo(() => {
    const list: NavItem[] = [];
    for (const r of results) list.push({ kind: "entity", item: r });
    for (const t of tasks) list.push({ kind: "task", item: t });
    return list;
  }, [results, tasks]);

  const safeActiveIndex =
    navItems.length > 0 ? Math.min(activeIndex, navItems.length - 1) : 0;

  const handleToggleTask = useCallback(
    async (task: TaskItem) => {
      const nextDone = !task.done;
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t))
      );
      try {
        const res = await fetch(`/api/tasks/${task.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ done: nextDone }),
        });
        if (res.ok) {
          triggerRefresh();
        } else {
          // Rollback on error
          setTasks((prev) =>
            prev.map((t) => (t.id === task.id ? { ...t, done: task.done } : t))
          );
        }
      } catch {
        setTasks((prev) =>
          prev.map((t) => (t.id === task.id ? { ...t, done: task.done } : t))
        );
      }
    },
    [triggerRefresh]
  );

  const activateNavItem = useCallback(
    (entry: NavItem) => {
      setCmdOpen(false);
      if (entry.kind === "entity") {
        router.push(entityHref(entry.item.id));
        return;
      }
      const targetId = entry.item.source_entity_id || entry.item.project_id;
      if (targetId) {
        router.push(entityHref(targetId));
      } else {
        router.push("/tasks");
      }
    },
    [router, setCmdOpen]
  );

  useEffect(() => {
    if (!cmdOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCmdOpen(false);
        return;
      }
      if (navItems.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % navItems.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + navItems.length) % navItems.length);
      } else if (e.key === "Enter") {
        const current = navItems[safeActiveIndex];
        if (current) {
          e.preventDefault();
          activateNavItem(current);
        }
      } else if (e.key === " " && e.target instanceof HTMLInputElement === false) {
        const current = navItems[safeActiveIndex];
        if (current?.kind === "task") {
          e.preventDefault();
          handleToggleTask(current.item);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen, setCmdOpen, navItems, safeActiveIndex, activateNavItem, handleToggleTask]);

  useEffect(() => {
    const el = itemRefs.current[safeActiveIndex];
    if (el) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [safeActiveIndex]);

  if (!cmdOpen) return null;

  const createQuickEntity = async (type: EntityType, defaultTitle: string) => {
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, title: defaultTitle, body: "" }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      triggerRefresh();
      setCmdOpen(false);
      router.push(entityHref(entity.id));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[12vh] px-4"
      onClick={() => setCmdOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-xl border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b px-4 py-3">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search entities, tasks, [[links]], #tags... (↑↓ navigate, Enter open)"
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCmdOpen(false)}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Type Filter Chips */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b bg-[var(--bg-sidebar)] overflow-x-auto">
          {(
            [
              ["", "All"],
              ["task", "Tasks"],
              ["project", "Projects"],
              ["meeting", "Meetings"],
              ["decision", "Decisions"],
              ["stakeholder", "Stakeholders"],
              ["capture", "Captures"],
              ["note", "Notes"],
            ] as Array<[PaletteFilter, string]>
          ).map(([val, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setTypeFilter(val);
                setActiveIndex(0);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                typeFilter === val
                  ? "bg-indigo-500 text-white"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="max-h-[55vh] overflow-y-auto divide-y">
          {/* Quick Actions */}
          {!query.trim() && typeFilter !== "task" && (
            <div className="p-2">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Quick Actions
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    setQuickCaptureOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Quick Capture
                </button>
                <button
                  type="button"
                  onClick={() => createQuickEntity("project", "New Project")}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  New Project
                </button>
                <button
                  type="button"
                  onClick={() => createQuickEntity("meeting", "New Meeting")}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  New Meeting
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    router.push("/decisions?new=1");
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  New Decision
                </button>
                <button
                  type="button"
                  onClick={() =>
                    createQuickEntity("stakeholder", "New Stakeholder")
                  }
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <UserPlus className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  New Stakeholder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    setImportMeetingOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Import Meeting Report
                </button>
                <a
                  href="/api/export/json"
                  download
                  onClick={(e) => {
                    if (isStaticMode()) {
                      e.preventDefault();
                      void downloadStaticExport("json");
                    }
                    setCmdOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <FileJson className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  Export JSON
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    setImportJsonOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <Upload className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  Import JSON
                </button>
                <a
                  href="/api/export"
                  download
                  onClick={(e) => {
                    if (isStaticMode()) {
                      e.preventDefault();
                      void downloadStaticExport("zip");
                    }
                    setCmdOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] text-left"
                >
                  <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Export Markdown
                </a>
              </div>
            </div>
          )}

          {/* Entities Section */}
          {typeFilter !== "task" && (
            <div className="p-2">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {loading
                  ? "Searching..."
                  : query.trim()
                    ? `Entities (${results.length})`
                    : "Recent Items"}
              </div>
              {results.length === 0 && !loading ? (
                <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                  No matching entities.
                </div>
              ) : (
                <div className="space-y-1 mt-1">
                  {results.map((r, idx) => {
                    const isSelected = safeActiveIndex === idx;
                    return (
                      <div
                        key={r.id}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                      >
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() =>
                            activateNavItem({ kind: "entity", item: r })
                          }
                          className={`w-full flex flex-col gap-1 rounded-lg px-3 py-2 text-left transition-colors ${
                            isSelected
                              ? "bg-[var(--bg-hover)] ring-1 ring-[var(--accent)]/40"
                              : "hover:bg-[var(--bg-hover)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                              {r.title}
                            </span>
                            <EntityTypeBadge type={r.type} />
                          </div>
                          {r.snippet && (
                            <p className="text-xs text-[var(--text-muted)] line-clamp-1">
                              {r.snippet}
                            </p>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tasks Section */}
          {(tasks.length > 0 || typeFilter === "task") && (
            <div className="p-2">
              <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span>Tasks ({tasks.length})</span>
                <span className="font-normal normal-case">
                  Click checkbox to toggle
                </span>
              </div>
              {tasks.length === 0 && !loading ? (
                <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                  No matching tasks.
                </div>
              ) : (
                <div className="space-y-1 mt-1">
                  {tasks.map((t, tIdx) => {
                    const globalIdx = results.length + tIdx;
                    const isSelected = safeActiveIndex === globalIdx;
                    return (
                      <div
                        key={t.id}
                        ref={(el) => {
                          itemRefs.current[globalIdx] = el;
                        }}
                        onMouseEnter={() => setActiveIndex(globalIdx)}
                        className={`flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors ${
                          isSelected
                            ? "bg-[var(--bg-hover)] ring-1 ring-[var(--accent)]/40"
                            : "hover:bg-[var(--bg-hover)]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={() => handleToggleTask(t)}
                          className="rounded border-zinc-400 shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            activateNavItem({ kind: "task", item: t })
                          }
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
                        >
                          <span
                            className={`text-sm truncate ${
                              t.done
                                ? "line-through text-[var(--text-muted)]"
                                : "text-[var(--text-primary)] font-medium"
                            }`}
                          >
                            {cleanTaskTitle(t.title)}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] shrink-0">
                            {t.assignee && <span>@{t.assignee}</span>}
                            {t.due_date && (
                              <span className="font-mono">{t.due_date}</span>
                            )}
                            <CheckSquare className="w-3.5 h-3.5 text-indigo-500" />
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
