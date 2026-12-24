"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { groupProjectsWithSlices } from "@/lib/project-filter";
import { cleanTaskTitle } from "@/lib/parser";
import type { Entity, TaskItem } from "@/lib/types";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  FolderKanban,
  Pencil,
  Search,
  Trash2,
  User,
} from "lucide-react";

type MenuView = "root" | "assign" | "project";

interface TaskContextMenuProps {
  task: TaskItem | null;
  position: { x: number; y: number } | null;
  projects: Entity[];
  stakeholders: Entity[];
  onClose: () => void;
  onEdit: (task: TaskItem) => void;
  onAssign: (task: TaskItem, nextAssignee: string) => Promise<void> | void;
  onLinkProject: (task: TaskItem, nextProjectId: string) => Promise<void> | void;
  onDelete: (task: TaskItem) => Promise<void> | void;
}

export function TaskContextMenu(props: TaskContextMenuProps) {
  if (!props.task || !props.position || typeof document === "undefined") {
    return null;
  }
  return (
    <TaskContextMenuInner
      key={`${props.task.id}:${props.position.x}:${props.position.y}`}
      {...props}
      task={props.task}
      position={props.position}
    />
  );
}

function TaskContextMenuInner({
  task,
  position,
  projects,
  stakeholders,
  onClose,
  onEdit,
  onAssign,
  onLinkProject,
  onDelete,
}: Omit<TaskContextMenuProps, "task" | "position"> & {
  task: TaskItem;
  position: { x: number; y: number };
}) {
  const [view, setView] = useState<MenuView>("root");
  const [query, setQuery] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (view === "assign" || view === "project") {
      const frame = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [view]);

  useEffect(() => {
    if (!task || !position) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (view !== "root") {
          setView("root");
          setQuery("");
        } else {
          onClose();
        }
      }
    };
    const handleScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const handleResize = () => onClose();

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [task, position, view, onClose]);

  const sortedStakeholders = useMemo(
    () =>
      [...stakeholders].sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
      ),
    [stakeholders]
  );

  const groupedProjects = useMemo(
    () => groupProjectsWithSlices(projects),
    [projects]
  );

  const filteredStakeholders = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedStakeholders;
    return sortedStakeholders.filter((s) =>
      [s.title, s.meta?.role, s.meta?.team]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [sortedStakeholders, query]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groupedProjects;
    return groupedProjects.filter(({ project, parentTitle }) =>
      `${parentTitle || ""} ${project.title}`.toLowerCase().includes(q)
    );
  }, [groupedProjects, query]);

  if (!task || !position || typeof document === "undefined") return null;

  const menuWidth = 240;
  const approxHeight = view === "root" ? 210 : 280;
  const left = Math.max(
    8,
    Math.min(position.x, window.innerWidth - menuWidth - 8)
  );
  const top = Math.max(
    8,
    Math.min(position.y, window.innerHeight - approxHeight - 8)
  );

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="Task actions"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        top,
        left,
        width: menuWidth,
        zIndex: 70,
      }}
      className="rounded-lg border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden text-xs"
    >
      <div className="px-2.5 py-1.5 border-b bg-[var(--bg-inset)] text-[10px] font-medium text-[var(--text-muted)] truncate">
        {cleanTaskTitle(task.title)}
      </div>

      {view === "root" ? (
        <div className="p-1 space-y-0.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onEdit(task);
              onClose();
            }}
            className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Pencil className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setQuery("");
              setView("assign");
            }}
            className="w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span className="flex items-center gap-2">
              <User className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Assign</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setQuery("");
              setView("project");
            }}
            className="w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span className="flex items-center gap-2">
              <FolderKanban className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Link to Project</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          </button>

          <div className="my-1 border-t" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void onDelete(task);
              onClose();
            }}
            className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-1.5 border-b px-2 py-1.5 bg-[var(--bg-inset)]">
            <button
              type="button"
              onClick={() => {
                setView("root");
                setQuery("");
              }}
              aria-label="Back to actions"
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                view === "assign" ? "Search stakeholder..." : "Search project..."
              }
              className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          <div className="max-h-52 overflow-y-auto p-1">
            {view === "assign" ? (
              <>
                {(!query.trim() ||
                  "unassigned".includes(query.trim().toLowerCase())) && (
                  <button
                    type="button"
                    onClick={() => {
                      void onAssign(task, "");
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                  >
                    <span>Unassigned</span>
                    {!task.assignee && (
                      <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    )}
                  </button>
                )}
                {filteredStakeholders.length === 0 ? (
                  <div className="px-2 py-2 text-center text-[var(--text-muted)]">
                    No matching stakeholder
                  </div>
                ) : (
                  filteredStakeholders.map((s) => {
                    const isSelected =
                      task.assignee.trim().toLowerCase() ===
                      s.title.toLowerCase();
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          void onAssign(task, s.title);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <span className="truncate">{s.title}</span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </>
            ) : (
              <>
                {(!query.trim() ||
                  "no project".includes(query.trim().toLowerCase())) && (
                  <button
                    type="button"
                    onClick={() => {
                      void onLinkProject(task, "");
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                  >
                    <span>No Project</span>
                    {!task.project_id && (
                      <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    )}
                  </button>
                )}
                {filteredProjects.length === 0 ? (
                  <div className="px-2 py-2 text-center text-[var(--text-muted)]">
                    No matching project
                  </div>
                ) : (
                  filteredProjects.map(({ project, isSlice }) => {
                    const isSelected = task.project_id === project.id;
                    return (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() => {
                          void onLinkProject(task, project.id);
                          onClose();
                        }}
                        className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] ${
                          isSlice ? "pl-5" : ""
                        }`}
                      >
                        <span className="truncate">
                          {isSlice ? `↳ ${project.title}` : project.title}
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
