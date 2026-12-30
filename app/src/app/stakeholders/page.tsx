"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useModals, useWorkspace } from "@/components/ThemeProvider";
import { StakeholderEmailModal } from "@/components/StakeholderEmailModal";
import { EntityMergePanel } from "@/components/EntityMergePanel";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { matchesProjectFilter, NO_PROJECT_FILTER } from "@/lib/project-filter";
import { buildTeamsChatUrl, resolveStakeholderTeamsInput } from "@/lib/teams";
import type { Entity, TaskItem } from "@/lib/types";
import {
  ArrowUpDown,
  ClipboardList,
  GitMerge,
  Mail,
  MessageSquare,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";

export default function StakeholdersPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const { openStakeholderPrep } = useModals();
  const router = useRouter();
  const [stakeholders, setStakeholders] = useState<Entity[]>([]);
  const [allEntities, setAllEntities] = useState<Entity[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [creating, setCreating] = useState(false);
  const [merging, setMerging] = useState(false);
  const [mergeSuccess, setMergeSuccess] = useState("");

  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [team, setTeam] = useState("");
  const [email, setEmail] = useState("");
  const [teamsLink, setTeamsLink] = useState("");
  const [emailTargetId, setEmailTargetId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities", { signal: controller.signal }),
      fetch("/api/tasks?includeArchived=true", { signal: controller.signal }),
    ])
      .then(async ([eRes, tRes]) => {
        if (controller.signal.aborted) return;
        if (eRes.ok) {
          const d = await eRes.json();
          const entities: Entity[] = d.entities || [];
          setAllEntities(entities);
          setStakeholders(entities.filter((e) => e.type === "stakeholder"));
        }
        if (tRes.ok) {
          const d = await tRes.json();
          setTasks(d.tasks || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "stakeholder",
        title: name.trim(),
        status: "active",
        meta: {
          role: role.trim(),
          team: team.trim(),
          email: email.trim() || undefined,
          teamsLink: teamsLink.trim() || undefined,
        },
        body: "",
      }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      setCreating(false);
      setName("");
      setRole("");
      setTeam("");
      setEmail("");
      setTeamsLink("");
      triggerRefresh();
      router.push(entityHref(entity.id));
    }
  };

  const projects = React.useMemo(
    () => allEntities.filter((e) => e.type === "project"),
    [allEntities]
  );

  const projectIdsByStakeholder = React.useMemo(() => {
    const map = new Map<string, Set<string>>();
    const byLowerTitle = new Map<string, string>();
    for (const s of stakeholders) {
      map.set(s.id, new Set());
      byLowerTitle.set(s.title.trim().toLowerCase(), s.id);
    }

    const add = (stakeholderId: string | undefined, projectId: string | null | undefined) => {
      if (!stakeholderId || !projectId) return;
      map.get(stakeholderId)?.add(projectId);
    };

    for (const t of tasks) {
      if (!t.project_id || !t.assignee) continue;
      add(byLowerTitle.get(t.assignee.trim().toLowerCase()), t.project_id);
    }

    for (const e of allEntities) {
      if (e.type === "project") {
        if (e.meta.owner) {
          add(byLowerTitle.get(e.meta.owner.trim().toLowerCase()), e.id);
        }
        const bodyLower = e.body.toLowerCase();
        for (const [lowerName, sId] of byLowerTitle) {
          if (bodyLower.includes(`[[${lowerName}]]`)) add(sId, e.id);
        }
      } else if (e.type === "meeting" && e.meta.projectId) {
        for (const att of e.meta.attendees || []) {
          add(byLowerTitle.get(att.trim().toLowerCase()), e.meta.projectId);
        }
        const bodyLower = e.body.toLowerCase();
        for (const [lowerName, sId] of byLowerTitle) {
          if (bodyLower.includes(`[[${lowerName}]]`)) add(sId, e.meta.projectId);
        }
      } else if (e.type === "decision" && e.meta.projectId) {
        for (const stk of e.meta.stakeholders || []) {
          add(byLowerTitle.get(stk.trim().toLowerCase()), e.meta.projectId);
        }
        const bodyLower = e.body.toLowerCase();
        for (const [lowerName, sId] of byLowerTitle) {
          if (bodyLower.includes(`[[${lowerName}]]`)) add(sId, e.meta.projectId);
        }
      }
    }

    for (const s of stakeholders) {
      const bodyLower = s.body.toLowerCase();
      for (const p of projects) {
        if (bodyLower.includes(`[[${p.title.toLowerCase()}]]`)) {
          add(s.id, p.id);
        }
      }
    }

    return map;
  }, [stakeholders, allEntities, tasks, projects]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return stakeholders
      .filter((s) => {
        if (q) {
          const matchesQuery =
            s.title.toLowerCase().includes(q) ||
            (s.meta.role || "").toLowerCase().includes(q) ||
            (s.meta.team || "").toLowerCase().includes(q);
          if (!matchesQuery) return false;
        }
        if (projectFilter) {
          const linked = projectIdsByStakeholder.get(s.id);
          if (projectFilter === NO_PROJECT_FILTER) {
            return !linked || linked.size === 0;
          }
          if (!linked || linked.size === 0) return false;
          let matched = false;
          for (const pid of linked) {
            if (matchesProjectFilter(pid, projectFilter, projects)) {
              matched = true;
              break;
            }
          }
          if (!matched) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = a.title.localeCompare(b.title, undefined, {
          sensitivity: "base",
        });
        return sortOrder === "asc" ? cmp : -cmp;
      });
  }, [
    stakeholders,
    query,
    projectFilter,
    projectIdsByStakeholder,
    projects,
    sortOrder,
  ]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Stakeholders
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {filtered.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            People you work with, their priorities, and every meeting, decision,
            and project they&apos;re linked to.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {stakeholders.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setMergeSuccess("");
                setMerging((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-sm)] transition-colors"
            >
              <GitMerge className="w-3.5 h-3.5" />
              Merge
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMerging(false);
              setCreating((c) => !c);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Stakeholder
          </button>
        </div>
      </div>

      {mergeSuccess && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{mergeSuccess}</span>
          <button
            type="button"
            onClick={() => setMergeSuccess("")}
            className="text-[11px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {merging && (
        <EntityMergePanel
          heading="Merge Duplicate Stakeholders"
          description="All assigned tasks, meeting attendees, decision stakeholders, wiki-links, tags, notes, and missing metadata from the source stakeholder will be transferred to the target stakeholder before removing the duplicate."
          entityNoun="stakeholder"
          endpoint="/api/stakeholders/merge"
          items={stakeholders}
          formatOptionLabel={(s) =>
            s.meta.role ? `${s.title} (${s.meta.role})` : s.title
          }
          onMerged={(msg) => {
            setMergeSuccess(msg);
            setMerging(false);
            triggerRefresh();
          }}
          onClose={() => setMerging(false)}
        />
      )}

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
        >
          <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            New Stakeholder
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name..."
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
              />
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Role (e.g. VP of Engineering)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <input
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                placeholder="Team / Org"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email ID (links to Teams)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <input
                value={teamsLink}
                onChange={(e) => setTeamsLink(e.target.value)}
                placeholder="Custom Teams URL (optional)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs sm:col-span-2"
              />
            </div>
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
                Save Stakeholder
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="relative w-full sm:max-w-sm">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter stakeholders by name, role, or team..."
            aria-label="Filter stakeholders"
            className="w-full rounded-md border bg-[var(--bg-card)] pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:border-[var(--border-strong)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ProjectFilterSelect
            projects={projects}
            value={projectFilter}
            onChange={setProjectFilter}
            noProjectLabel="No Project"
          />
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
            }
            title={sortOrder === "asc" ? "Sorted A–Z (click for Z–A)" : "Sorted Z–A (click for A–Z)"}
            className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {sortOrder === "asc" ? "A–Z" : "Z–A"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filtered.map((s) => {
          const teamsUrl = buildTeamsChatUrl(resolveStakeholderTeamsInput(s));
          const initials =
            s.title
              .trim()
              .split(/\s+/)
              .map((w) => w[0] || "")
              .join("")
              .slice(0, 2)
              .toUpperCase() || "?";
          return (
            <div
              key={s.id}
              onClick={() => router.push(entityHref(s.id))}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(entityHref(s.id));
                }
              }}
              className="group rounded-lg border bg-[var(--bg-card)] p-4 shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] transition-colors space-y-2 cursor-pointer flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-md border bg-[var(--bg-inset)] text-[var(--text-primary)] flex items-center justify-center font-mono font-semibold text-xs shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors truncate">
                      {s.title}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {[s.meta.role, s.meta.team].filter(Boolean).join(" · ") ||
                        "Stakeholder"}
                    </p>
                  </div>
                </div>
                {s.body && (
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2 pt-1">
                    {s.body.replace(/[#*[\]`]/g, "")}
                  </p>
                )}
              </div>
              <div className="pt-2 border-t flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openStakeholderPrep(s.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded border bg-[var(--bg-inset)] hover:border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)] transition-colors"
                >
                  <ClipboardList className="w-3 h-3" />
                  1:1 Prep
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEmailTargetId(s.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded border bg-[var(--bg-inset)] hover:border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <Mail className="w-3 h-3" />
                  Email
                </button>
                {teamsUrl && (
                  <a
                    href={teamsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 rounded border bg-[var(--bg-inset)] hover:border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Teams
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {emailTargetId && (
        <StakeholderEmailModal
          stakeholderId={emailTargetId}
          stakeholders={stakeholders}
          onClose={() => setEmailTargetId(null)}
        />
      )}
    </div>
  );
}
