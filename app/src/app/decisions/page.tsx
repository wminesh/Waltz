"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWorkspace } from "@/components/ThemeProvider";
import { StatusBadge } from "@/components/EntityBadge";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { ProjectSelect } from "@/components/ProjectSelect";
import { matchesProjectFilter } from "@/lib/project-filter";
import {
  buildTeamsChatUrl,
  findStakeholderByName,
  resolveStakeholderTeamsInput,
} from "@/lib/teams";
import type { DecisionStatus, Entity } from "@/lib/types";
import { GitCommitHorizontal, MessageSquare, Plus } from "lucide-react";

const DECISION_STATUSES: Array<{ value: DecisionStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "proposed", label: "Proposed" },
  { value: "accepted", label: "Accepted" },
  { value: "superseded", label: "Superseded" },
  { value: "revisited", label: "Revisited" },
];

export default function DecisionsPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const router = useRouter();
  const [decisions, setDecisions] = useState<Entity[]>([]);
  const [projects, setProjects] = useState<Entity[]>([]);
  const [stakeholders, setStakeholders] = useState<Entity[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<DecisionStatus>("proposed");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectId, setProjectId] = useState("");
  const [contextText, setContextText] = useState("");
  const [decisionText, setDecisionText] = useState("");
  const [rationaleText, setRationaleText] = useState("");
  const [teamsLink, setTeamsLink] = useState("");
  const [formError, setFormError] = useState("");

  // Open creation form when navigated via /decisions?new=1 without hydration mismatch
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      const timer = window.setTimeout(() => setCreating(true), 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities?type=decision", { signal: controller.signal }),
      fetch("/api/entities?type=project", { signal: controller.signal }),
      fetch("/api/entities?type=stakeholder", { signal: controller.signal }),
    ])
      .then(async ([dRes, pRes, sRes]) => {
        if (controller.signal.aborted) return;
        if (dRes.ok) {
          const d = await dRes.json();
          setDecisions(d.entities || []);
        }
        if (pRes.ok) {
          const p = await pRes.json();
          setProjects(p.entities || []);
        }
        if (sRes.ok) {
          const s = await sRes.json();
          setStakeholders(s.entities || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const projectMap = new Map(projects.map((p) => [p.id, p.title]));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!title.trim()) return;
    if (!projectId) {
      setFormError("Please select a project for this decision.");
      return;
    }
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "decision",
        title: title.trim(),
        status,
        meta: {
          date,
          projectId,
          context: contextText.trim(),
          decision: decisionText.trim(),
          rationale: rationaleText.trim(),
          teamsLink: teamsLink.trim() || undefined,
        },
        body: "",
      }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      setCreating(false);
      setTitle("");
      setProjectId("");
      setContextText("");
      setDecisionText("");
      setRationaleText("");
      setTeamsLink("");
      triggerRefresh();
      router.push(entityHref(entity.id));
    } else {
      const err = await res.json().catch(() => null);
      setFormError(err?.error || "Failed to save decision.");
    }
  };

  const filtered = decisions.filter((d) => {
    if (statusFilter && d.status !== statusFilter) return false;
    if (!matchesProjectFilter(d.meta.projectId, projectFilter, projects)) {
      return false;
    }
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-end justify-between gap-4 border-b pb-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2.5">
            <GitCommitHorizontal className="w-5 h-5 text-[var(--status-warning)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Decisions Log
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {filtered.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            ADR-lite log of product &amp; architecture decisions, trade-offs, and
            rationale.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Decision
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
        >
          <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Log Decision
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                autoFocus
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Decision title..."
                className="sm:col-span-2 rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
              />
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DecisionStatus)}
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              >
                <option value="proposed">Proposed</option>
                <option value="accepted">Accepted</option>
                <option value="superseded">Superseded</option>
                <option value="revisited">Revisited</option>
              </select>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-mono"
              />
            </div>
            <ProjectSelect
              value={projectId}
              projects={projects}
              allowEmpty={false}
              placeholder="Select a Project (required)..."
              ariaLabel="Decision project"
              onChange={(nextProjectId) => {
                setProjectId(nextProjectId);
                if (formError) setFormError("");
              }}
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            />
            {projects.length === 0 && (
              <p className="text-xs text-[var(--status-warning)]">
                No projects found.{" "}
                <Link href="/projects" className="underline font-medium">
                  Create a project
                </Link>{" "}
                first before logging a decision.
              </p>
            )}
            {formError && (
              <p className="text-xs text-[var(--status-danger)]">
                {formError}
              </p>
            )}
            <textarea
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              rows={2}
              placeholder="Context / Problem..."
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            />
            <textarea
              value={decisionText}
              onChange={(e) => setDecisionText(e.target.value)}
              rows={2}
              placeholder="Decision made..."
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            />
            <textarea
              value={rationaleText}
              onChange={(e) => setRationaleText(e.target.value)}
              rows={2}
              placeholder="Rationale / Trade-offs..."
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            />
            <input
              value={teamsLink}
              onChange={(e) => setTeamsLink(e.target.value)}
              placeholder="Teams link or email/UPN (optional — auto-resolved from linked stakeholders if blank)"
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
                disabled={projects.length === 0 || !projectId}
                className="px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium shadow-[var(--shadow-sm)] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Save Decision
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex rounded-md border bg-[var(--bg-inset)] p-0.5 flex-wrap">
          {DECISION_STATUSES.map((s) => (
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

        <ProjectFilterSelect
          projects={projects}
          value={projectFilter}
          onChange={setProjectFilter}
        />
      </div>

      {/* Decisions Table */}
      <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b bg-[var(--bg-inset)] font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
              <th className="py-2.5 px-4">Decision</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4">Project</th>
              <th className="py-2.5 px-4">Date</th>
              <th className="py-2.5 px-4 text-right">Teams</th>
            </tr>
          </thead>
          <tbody className="divide-y text-sm">
            {filtered.map((d) => {
              const reminderMsg = `Following up on decision: "${d.title}" (${d.status || "proposed"})`;
              const stakeholderTargets = (d.meta.stakeholders || [])
                .map((name) => {
                  const stk = findStakeholderByName(stakeholders, name);
                  const url = stk
                    ? buildTeamsChatUrl(
                        resolveStakeholderTeamsInput(stk),
                        reminderMsg
                      )
                    : null;
                  return url ? { name, url } : null;
                })
                .filter((x): x is { name: string; url: string } => Boolean(x));
              const fallbackUrl = d.meta.teamsLink
                ? buildTeamsChatUrl(d.meta.teamsLink, reminderMsg)
                : null;

              return (
                <tr
                  key={d.id}
                  className="hover:bg-[var(--bg-hover)]/40 transition-colors"
                >
                  <td className="py-3 px-4">
                    <Link
                      href={entityHref(d.id)}
                      className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors"
                    >
                      {d.title}
                    </Link>
                    {d.meta.decision && (
                      <p className="text-xs text-[var(--text-muted)] line-clamp-1 mt-0.5">
                        {d.meta.decision}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge status={d.status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                    {d.meta.projectId && projectMap.get(d.meta.projectId) ? (
                      <Link
                        href={entityHref(d.meta.projectId)}
                        className="rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        {projectMap.get(d.meta.projectId)}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                    {d.meta.date || d.updated_at.slice(0, 10)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                      {stakeholderTargets.length > 0 ? (
                        stakeholderTargets.map((t) => (
                          <a
                            key={t.name}
                            href={t.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Message ${t.name} on Teams about this decision`}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>{t.name.split(" ")[0]}</span>
                          </a>
                        ))
                      ) : fallbackUrl ? (
                        <a
                          href={fallbackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Send Teams reminder about this decision"
                          className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>Teams</span>
                        </a>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">
                          —
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
