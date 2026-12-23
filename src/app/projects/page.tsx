"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/ThemeProvider";
import { StatusBadge } from "@/components/EntityBadge";
import type { Entity, ProjectHorizon, ProjectStatus } from "@/lib/types";
import { FolderKanban, Plus } from "lucide-react";

const STATUSES: Array<{ value: ProjectStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "in_progress", label: "In Progress" },
  { value: "planned", label: "Planned" },
  { value: "idea", label: "Idea" },
  { value: "blocked", label: "Blocked" },
  { value: "shipped", label: "Shipped" },
];

export default function ProjectsPage() {
  const { refreshTick, triggerRefresh } = useApp();
  const router = useRouter();
  const [projects, setProjects] = useState<Entity[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newHorizon, setNewHorizon] = useState<ProjectHorizon>("now");
  const [newQuarter, setNewQuarter] = useState("Q1 2027");
  const [newSummary, setNewSummary] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/entities?type=project");
    if (res.ok) {
      const d = await res.json();
      setProjects(d.entities || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "project",
        title: newTitle.trim(),
        status: "planned",
        horizon: newHorizon,
        quarter: newQuarter,
        meta: { summary: newSummary.trim() },
        body: newSummary.trim() ? `## Summary\n${newSummary.trim()}\n` : "",
      }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      setNewTitle("");
      setNewSummary("");
      setCreating(false);
      triggerRefresh();
      router.push(`/entity/${entity.id}`);
    }
  };

  const filtered = projects.filter((p) =>
    statusFilter ? p.status === statusFilter : true
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <FolderKanban className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Projects
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {filtered.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Track initiatives, briefs, linked meetings, decisions, and action items.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          New Project
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
        >
          <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            New Project Brief
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                autoFocus
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Project name..."
                className="sm:col-span-2 rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
              />
              <select
                value={newHorizon}
                onChange={(e) => setNewHorizon(e.target.value as ProjectHorizon)}
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              >
                <option value="now">Now</option>
                <option value="next">Next</option>
                <option value="later">Later</option>
              </select>
              <select
                value={newQuarter}
                onChange={(e) => setNewQuarter(e.target.value)}
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              >
                <option value="Q1 2027">Q1 2027</option>
                <option value="Q2 2027">Q2 2027</option>
                <option value="Q3 2027">Q3 2027</option>
                <option value="Q4 2027">Q4 2027</option>
                <option value="unscheduled">Unscheduled</option>
              </select>
            </div>
            <input
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="One-line goal or summary..."
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-3 py-1.5 text-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium shadow-[var(--shadow-sm)]"
              >
                Create Project
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Status Filter */}
      <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5 flex-wrap">
        {STATUSES.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => setStatusFilter(s.value)}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              statusFilter === s.value
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Project Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filtered.map((p) => (
          <Link
            key={p.id}
            href={`/entity/${p.id}`}
            className="group rounded-lg border bg-[var(--bg-card)] p-4 shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                  {p.title}
                </h2>
                <StatusBadge status={p.status} />
              </div>
              {p.meta.summary && (
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {p.meta.summary}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t text-[11px] text-[var(--text-muted)]">
              <div className="flex items-center gap-1.5 font-mono">
                {p.horizon && (
                  <span className="uppercase text-[10px] font-medium px-1.5 py-0.5 rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)]">
                    {p.horizon}
                  </span>
                )}
                {p.quarter && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-inset)] tabular-nums">
                    {p.quarter}
                  </span>
                )}
              </div>
              {p.tags && p.tags.length > 0 && (
                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                  {p.tags.slice(0, 3).map((t) => (
                    <span key={t} className="text-[var(--status-info)]">
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
