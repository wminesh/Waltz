"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useModals, useTheme, useWorkspace } from "./ThemeProvider";
import { downloadStaticExport } from "@/lib/static-api";
import { entityHref, isStaticMode } from "@/lib/static-mode";
import { CommandPalette } from "./CommandPalette";
import { ImportMeetingModal } from "./ImportMeetingModal";
import { ImportJsonModal } from "./ImportJsonModal";
import { QuickCaptureModal } from "./QuickCaptureModal";
import { AutoSaveIndicator } from "./AutoSaveIndicator";
import { TrashDrawer } from "./TrashDrawer";
import { StakeholderPrepDrawer } from "./StakeholderPrepDrawer";
import { groupProjectsWithSlices } from "@/lib/project-filter";
import {
  getOrCreateSessionMeta,
  readActivityEntries,
  subscribeActivityLog,
  type ActivityEntry,
} from "@/lib/activity-log";
import type { Entity } from "@/lib/types";
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Database,
  Download,
  FileJson,
  FolderKanban,
  GitBranch,
  GitCommitHorizontal,
  History,
  Home,
  Map as MapIcon,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Sun,
  Trash2,
  Upload,
  Users,
} from "lucide-react";

interface MetaCounts {
  hasSampleData: boolean;
  counts: {
    totalEntities: number;
    unprocessedCaptures: number;
    openTasks: number;
    trashedEntities?: number;
  };
}

type ExpandableSectionKey = "project" | "meeting" | "stakeholder";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  expandKey?: ExpandableSectionKey;
}

const EMPTY_ACTIVITY: ActivityEntry[] = [];
function getEmptyActivitySnapshot(): ActivityEntry[] {
  return EMPTY_ACTIVITY;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, themePreference, cycleTheme } = useTheme();
  const {
    setCmdOpen,
    setQuickCaptureOpen,
    setImportJsonOpen,
    setTrashOpen,
    undoToast,
    dismissUndoToast,
  } = useModals();
  const { refreshTick, triggerRefresh } = useWorkspace();
  const [collapsed, setCollapsed] = useState(false);
  const [meta, setMeta] = useState<MetaCounts | null>(null);
  const [sidebarEntities, setSidebarEntities] = useState<Entity[]>([]);
  const [sectionOverrides, setSectionOverrides] = useState<
    Partial<Record<ExpandableSectionKey, boolean>>
  >({});
  const [clearingSample, setClearingSample] = useState(false);
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const dataMenuRef = useRef<HTMLDivElement>(null);

  const activityEntries = useSyncExternalStore(
    subscribeActivityLog,
    readActivityEntries,
    getEmptyActivitySnapshot
  );

  const sessionChangeCount = useMemo(() => {
    if (activityEntries.length === 0) return 0;
    const { sessionId } = getOrCreateSessionMeta();
    return activityEntries.filter((e) => e.sessionId === sessionId).length;
  }, [activityEntries]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/meta", { signal: controller.signal }),
      fetch("/api/entities", { signal: controller.signal }),
    ])
      .then(async ([metaRes, entRes]) => {
        if (controller.signal.aborted) return;
        if (metaRes.ok) {
          const d = await metaRes.json();
          setMeta(d);
        }
        if (entRes.ok) {
          const d = await entRes.json();
          setSidebarEntities(d.entities || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const activeEntityId = pathname.startsWith("/entity/")
    ? pathname.slice("/entity/".length).split("/")[0]
    : null;

  const activeEntity = useMemo(
    () =>
      activeEntityId
        ? sidebarEntities.find((e) => e.id === activeEntityId) ?? null
        : null,
    [activeEntityId, sidebarEntities]
  );

  const navProjects = useMemo(() => {
    const activeProjects = sidebarEntities.filter(
      (e) =>
        e.type === "project" &&
        (e.status !== "shipped" || e.id === activeEntityId)
    );
    return groupProjectsWithSlices(activeProjects);
  }, [sidebarEntities, activeEntityId]);

  const { navMeetings, hasMoreMeetings } = useMemo(() => {
    const meetings = sidebarEntities
      .filter((e) => e.type === "meeting")
      .sort((a, b) => {
        const da = a.meta.date || a.created_at.slice(0, 10);
        const db = b.meta.date || b.created_at.slice(0, 10);
        if (da !== db) return db.localeCompare(da);
        return b.updated_at.localeCompare(a.updated_at);
      });
    return {
      navMeetings: meetings.slice(0, 8),
      hasMoreMeetings: meetings.length > 8,
    };
  }, [sidebarEntities]);

  const navStakeholders = useMemo(
    () =>
      sidebarEntities
        .filter((e) => e.type === "stakeholder")
        .sort((a, b) => a.title.localeCompare(b.title)),
    [sidebarEntities]
  );

  const autoExpandedKey: ExpandableSectionKey | null = useMemo(() => {
    if (pathname.startsWith("/projects") || activeEntity?.type === "project") {
      return "project";
    }
    if (pathname.startsWith("/meetings") || activeEntity?.type === "meeting") {
      return "meeting";
    }
    if (
      pathname.startsWith("/stakeholders") ||
      activeEntity?.type === "stakeholder"
    ) {
      return "stakeholder";
    }
    return null;
  }, [pathname, activeEntity]);

  useEffect(() => {
    if (!dataMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        dataMenuRef.current &&
        !dataMenuRef.current.contains(e.target as Node)
      ) {
        setDataMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDataMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [dataMenuOpen]);

  const handleClearSample = async () => {
    setClearingSample(true);
    try {
      const res = await fetch("/api/meta", { method: "DELETE" });
      if (res.ok) {
        triggerRefresh();
        setDataMenuOpen(false);
      }
    } finally {
      setClearingSample(false);
    }
  };

  const navGroups: Array<{ label: string; items: NavItem[] }> = [
    {
      label: "Capture",
      items: [
        {
          href: "/",
          label: "Home",
          icon: Home,
          badge: meta?.counts.unprocessedCaptures || 0,
        },
        {
          href: "/tasks",
          label: "Tasks",
          icon: CheckSquare,
          badge: meta?.counts.openTasks || 0,
        },
        {
          href: "/activity",
          label: "Activity",
          icon: History,
          badge: sessionChangeCount,
        },
      ],
    },
    {
      label: "Strategy",
      items: [
        {
          href: "/projects",
          label: "Projects",
          icon: FolderKanban,
          expandKey: "project",
        },
        { href: "/roadmap", label: "Roadmap", icon: MapIcon },
        { href: "/decisions", label: "Decisions", icon: GitCommitHorizontal },
      ],
    },
    {
      label: "Context",
      items: [
        {
          href: "/meetings",
          label: "Meetings",
          icon: CalendarDays,
          expandKey: "meeting",
        },
        {
          href: "/stakeholders",
          label: "Stakeholders",
          icon: Users,
          expandKey: "stakeholder",
        },
        { href: "/graph", label: "Graph", icon: GitBranch },
      ],
    },
  ];

  const themeLabel =
    themePreference === "system"
      ? `System (${theme === "dark" ? "Dark" : "Light"})`
      : themePreference === "dark"
        ? "Dark"
        : "Light";

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Left Sidebar */}
      <aside
        className={`flex flex-col border-r bg-[var(--bg-sidebar)] transition-[width] duration-150 ease-out shrink-0 ${
          collapsed ? "w-14" : "w-56"
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex items-center h-12 border-b px-3 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          {!collapsed && (
            <Link
              href="/"
              className="flex items-center gap-2.5 min-w-0 group"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-[var(--accent)] text-[var(--accent-fg)] font-mono text-[11px] font-bold tracking-tighter">
                W
              </span>
              <span className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-semibold text-[13px] tracking-[-0.02em] text-[var(--text-primary)]">
                  Waltz
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  PM
                </span>
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
          {navGroups.map((group, groupIdx) => (
            <div key={group.label} className="space-y-0.5">
              {!collapsed ? (
                <div className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  {group.label}
                </div>
              ) : (
                groupIdx > 0 && (
                  <div className="mx-2 my-2 border-t border-[var(--border)]" />
                )
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href) ||
                      (item.expandKey !== undefined &&
                        activeEntity?.type === item.expandKey);
                const expandKey = item.expandKey;
                const isExpanded =
                  !collapsed &&
                  expandKey !== undefined &&
                  (sectionOverrides[expandKey] ??
                    autoExpandedKey === expandKey);

                return (
                  <div key={item.href} className="space-y-0.5">
                    <div
                      className={`flex items-center rounded-md text-[13px] font-medium transition-colors ${
                        collapsed ? "justify-center" : ""
                      } ${
                        active
                          ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border)] shadow-[var(--shadow-sm)]"
                          : "border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Link
                        href={item.href}
                        title={collapsed ? item.label : undefined}
                        className={`flex-1 flex items-center justify-between min-w-0 py-1.5 ${
                          collapsed ? "justify-center px-0" : "pl-2.5 pr-1.5"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active
                                ? "text-[var(--accent-text)]"
                                : "text-[var(--text-muted)]"
                            }`}
                          />
                          {!collapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </span>
                        {!collapsed &&
                          item.badge !== undefined &&
                          item.badge > 0 && (
                            <span
                              className={`ml-2 font-mono tabular-nums text-[10px] font-medium px-1.5 py-0.5 rounded ${
                                active
                                  ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                                  : "bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                      </Link>
                      {!collapsed && expandKey && (
                        <button
                          type="button"
                          onClick={() =>
                            setSectionOverrides((prev) => ({
                              ...prev,
                              [expandKey]: !isExpanded,
                            }))
                          }
                          aria-label={
                            isExpanded
                              ? `Collapse ${item.label}`
                              : `Expand ${item.label}`
                          }
                          aria-expanded={isExpanded}
                          className="p-1 mr-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {isExpanded && expandKey === "project" && (
                      <div className="ml-3 pl-2.5 border-l border-[var(--border)] space-y-0.5 py-0.5">
                        {navProjects.length === 0 ? (
                          <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                            No active projects
                          </div>
                        ) : (
                          navProjects.map(({ project, isSlice }) => {
                            const isCurrent = activeEntityId === project.id;
                            return (
                              <Link
                                key={project.id}
                                href={entityHref(project.id)}
                                title={project.title}
                                className={`block truncate rounded px-2 py-1 text-[12px] transition-colors ${
                                  isSlice ? "pl-4" : ""
                                } ${
                                  isCurrent
                                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                {isSlice ? `↳ ${project.title}` : project.title}
                              </Link>
                            );
                          })
                        )}
                      </div>
                    )}

                    {isExpanded && expandKey === "meeting" && (
                      <div className="ml-3 pl-2.5 border-l border-[var(--border)] space-y-0.5 py-0.5">
                        {navMeetings.length === 0 ? (
                          <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                            No meetings yet
                          </div>
                        ) : (
                          <>
                            {navMeetings.map((m) => {
                              const isCurrent = activeEntityId === m.id;
                              return (
                                <Link
                                  key={m.id}
                                  href={entityHref(m.id)}
                                  title={m.title}
                                  className={`block truncate rounded px-2 py-1 text-[12px] transition-colors ${
                                    isCurrent
                                      ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium"
                                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  }`}
                                >
                                  {m.title}
                                </Link>
                              );
                            })}
                            {hasMoreMeetings && (
                              <Link
                                href="/meetings"
                                className="block px-2 py-1 text-[11px] text-[var(--accent-text)] hover:underline"
                              >
                                All meetings →
                              </Link>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {isExpanded && expandKey === "stakeholder" && (
                      <div className="ml-3 pl-2.5 border-l border-[var(--border)] space-y-0.5 py-0.5">
                        {navStakeholders.length === 0 ? (
                          <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                            No stakeholders yet
                          </div>
                        ) : (
                          navStakeholders.map((s) => {
                            const isCurrent = activeEntityId === s.id;
                            return (
                              <Link
                                key={s.id}
                                href={entityHref(s.id)}
                                title={s.title}
                                className={`block truncate rounded px-2 py-1 text-[12px] transition-colors ${
                                  isCurrent
                                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                {s.title}
                              </Link>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Workspace & Data Popover */}
        <div ref={dataMenuRef} className="relative border-t p-2">
          <button
            type="button"
            onClick={() => setDataMenuOpen((v) => !v)}
            title="Workspace & Data"
            aria-expanded={dataMenuOpen}
            className={`w-full flex items-center rounded-md px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors ${
              collapsed ? "justify-center px-0" : "justify-between"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="relative shrink-0">
                <Database className="w-4 h-4 text-[var(--text-muted)]" />
                {meta?.hasSampleData && (
                  <span
                    className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--status-warning)]"
                    title="Sample data loaded"
                  />
                )}
              </span>
              {!collapsed && <span className="truncate">Workspace &amp; Data</span>}
            </span>
            {!collapsed && (
              <ChevronUp
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
                  dataMenuOpen ? "" : "rotate-180"
                }`}
              />
            )}
          </button>

          {dataMenuOpen && (
            <div
              className={`absolute bottom-full mb-1.5 z-50 w-56 rounded-lg border bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] space-y-0.5 ${
                collapsed ? "left-2" : "left-2 right-2 w-auto"
              }`}
            >
              <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Backup &amp; Portability
              </div>
              <a
                href="/api/export/json"
                download
                onClick={(e) => {
                  if (isStaticMode()) {
                    e.preventDefault();
                    void downloadStaticExport("json");
                  }
                  setDataMenuOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <FileJson className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>Export JSON</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setDataMenuOpen(false);
                  setImportJsonOpen(true);
                }}
                className="w-full flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>Import JSON</span>
              </button>
              <a
                href="/api/export"
                download
                onClick={(e) => {
                  if (isStaticMode()) {
                    e.preventDefault();
                    void downloadStaticExport("zip");
                  }
                  setDataMenuOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>Export Markdown ZIP</span>
              </a>

              <div className="my-1 border-t border-[var(--border)]" />
              <button
                type="button"
                onClick={() => {
                  setDataMenuOpen(false);
                  setTrashOpen(true);
                }}
                className="w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Trash2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Trash</span>
                </span>
                {(meta?.counts.trashedEntities ?? 0) > 0 && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-muted)]">
                    {meta?.counts.trashedEntities}
                  </span>
                )}
              </button>

              {meta?.hasSampleData && (
                <>
                  <div className="my-1 border-t border-[var(--border)]" />
                  <button
                    type="button"
                    disabled={clearingSample}
                    onClick={handleClearSample}
                    className="w-full flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--status-warning)] hover:bg-[var(--status-warning-soft)] transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {clearingSample ? "Clearing..." : "Clear sample data"}
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="h-12 border-b bg-[var(--bg-app)] px-5 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="flex items-center justify-between gap-3 w-full max-w-md rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)] transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Search context, [[entities]], #tags...
              </span>
            </span>
            <kbd className="rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)] shrink-0">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <AutoSaveIndicator />
            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              title="Quick Capture (⌘⇧C)"
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] transition-colors shadow-[var(--shadow-sm)]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Quick Capture</span>
            </button>
            <button
              type="button"
              onClick={cycleTheme}
              title={`Theme: ${themeLabel} (click to cycle)`}
              aria-label={`Theme: ${themeLabel}`}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] transition-colors"
            >
              {themePreference === "system" ? (
                <Monitor className="w-3.5 h-3.5" />
              ) : themePreference === "dark" ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <Sun className="w-3.5 h-3.5" />
              )}
              <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                {themePreference === "system" ? "Auto" : themePreference}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto [scrollbar-gutter:stable] bg-drafting-grid p-6">
          {children}
        </main>
      </div>

      <CommandPalette />
      <QuickCaptureModal />
      <ImportMeetingModal />
      <ImportJsonModal />
      <TrashDrawer />
      <StakeholderPrepDrawer />

      {undoToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-lg border bg-[var(--bg-elevated)] px-4 py-2.5 shadow-xl text-xs">
          <span className="text-[var(--text-primary)] font-medium">
            {undoToast.label}
          </span>
          <button
            type="button"
            onClick={async () => {
              const fn = undoToast.onUndo;
              dismissUndoToast();
              await fn();
            }}
            className="rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-2.5 py-1 font-medium text-[var(--accent-fg)] transition-colors"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={dismissUndoToast}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
