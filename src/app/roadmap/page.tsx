"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/ThemeProvider";
import { StatusBadge } from "@/components/EntityBadge";
import type { Entity, ProjectHorizon } from "@/lib/types";
import { Map as MapIcon } from "lucide-react";

const HORIZONS: Array<{ key: ProjectHorizon; label: string; desc: string }> = [
  { key: "now", label: "Now", desc: "Active execution & immediate priorities" },
  { key: "next", label: "Next", desc: "Committed upcoming work" },
  { key: "later", label: "Later", desc: "Exploratory & future bets" },
];

const QUARTERS = [
  "Q1 2027",
  "Q2 2027",
  "Q3 2027",
  "Q4 2027",
  "unscheduled",
];

export default function RoadmapPage() {
  const { refreshTick, triggerRefresh } = useApp();
  const [projects, setProjects] = useState<Entity[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");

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

  const moveProject = async (
    id: string,
    horizon: ProjectHorizon,
    quarter: string
  ) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, horizon, quarter } : p))
    );
    await fetch(`/api/entities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ horizon, quarter }),
    });
    triggerRefresh();
  };

  const filtered = projects.filter((p) =>
    statusFilter ? p.status === statusFilter : true
  );

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <MapIcon className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Roadmap Matrix
            </h1>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Now / Next / Later swimlanes across Quarterly columns. Drag &amp; drop
            project cards to reprioritize.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="idea">Idea</option>
          <option value="planned">Planned</option>
          <option value="in_progress">In Progress</option>
          <option value="blocked">Blocked</option>
          <option value="shipped">Shipped</option>
        </select>
      </div>

      {/* 2D Matrix */}
      <div className="overflow-x-auto pb-4">
        <div className="min-w-[960px] rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
          {/* Column Headers */}
          <div className="grid grid-cols-[150px_repeat(5,minmax(160px,1fr))] border-b bg-[var(--bg-inset)]">
            <div className="p-3 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)] border-r">
              Horizon
            </div>
            {QUARTERS.map((q) => (
              <div
                key={q}
                className="p-3 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-secondary)] border-r last:border-r-0 tabular-nums"
              >
                {q === "unscheduled" ? "Unscheduled" : q}
              </div>
            ))}
          </div>

          {/* Swimlanes */}
          {HORIZONS.map((h) => (
            <div
              key={h.key}
              className="grid grid-cols-[150px_repeat(5,minmax(160px,1fr))] border-b last:border-b-0 min-h-[150px]"
            >
              <div className="p-3 border-r bg-[var(--bg-inset)]/60 flex flex-col justify-start">
                <span className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  {h.label}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] mt-1">
                  {h.desc}
                </span>
              </div>

              {QUARTERS.map((q) => {
                const cellProjects = filtered.filter((p) => {
                  const pHorizon = p.horizon || "later";
                  const pQuarter = p.quarter || "unscheduled";
                  return pHorizon === h.key && pQuarter === q;
                });

                return (
                  <div
                    key={q}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggingId) {
                        moveProject(draggingId, h.key, q);
                        setDraggingId(null);
                      }
                    }}
                    className="p-2.5 border-r last:border-r-0 space-y-2 hover:bg-[var(--bg-hover)]/40 transition-colors"
                  >
                    {cellProjects.map((p) => (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={() => setDraggingId(p.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className="rounded-md border bg-[var(--bg-app)] p-2.5 shadow-[var(--shadow-sm)] cursor-grab active:cursor-grabbing hover:border-[var(--border-strong)] transition-colors space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <Link
                            href={`/entity/${p.id}`}
                            className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] leading-snug transition-colors"
                          >
                            {p.title}
                          </Link>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <StatusBadge status={p.status} />
                        </div>
                        {p.meta.summary && (
                          <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                            {p.meta.summary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
