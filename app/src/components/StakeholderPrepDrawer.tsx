"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useModals, useWorkspace } from "./ThemeProvider";
import { StatusBadge } from "./EntityBadge";
import { cleanTaskTitle } from "@/lib/parser";
import { formatStakeholderPrepMarkdown } from "@/lib/stakeholder-prep";
import { buildTeamsChatUrl, resolveStakeholderTeamsInput } from "@/lib/teams";
import { StakeholderEmailModal } from "./StakeholderEmailModal";
import type { StakeholderPrepBrief } from "@/lib/types";
import {
  AlertOctagon,
  CalendarDays,
  Check,
  CheckSquare,
  Copy,
  GitCommitHorizontal,
  Link2,
  Mail,
  MessageSquare,
  Users,
  X,
} from "lucide-react";

export function StakeholderPrepDrawer() {
  const { prepStakeholderId, closeStakeholderPrep } = useModals();
  const { refreshTick, triggerRefresh } = useWorkspace();
  const [brief, setBrief] = useState<StakeholderPrepBrief | null>(null);
  const [loadedForKey, setLoadedForKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const requestKey = prepStakeholderId
    ? `${prepStakeholderId}:${refreshTick}`
    : null;
  const loading = Boolean(requestKey) && loadedForKey !== requestKey;

  useEffect(() => {
    if (!prepStakeholderId || !requestKey) return;
    let cancelled = false;
    fetch(`/api/stakeholders/${encodeURIComponent(prepStakeholderId)}/prep`)
      .then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => null);
          throw new Error(
            err?.error ||
              (r.status === 404
                ? "Stakeholder not found."
                : `Failed to load 1:1 prep (${r.status}).`)
          );
        }
        return r.json();
      })
      .then((data) => {
        if (!cancelled) {
          setBrief(data?.brief || null);
          setErrorMsg(data?.brief ? "" : "Stakeholder not found.");
          setLoadedForKey(requestKey);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBrief(null);
          setErrorMsg(
            err instanceof Error ? err.message : "Failed to load 1:1 prep."
          );
          setLoadedForKey(requestKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [prepStakeholderId, requestKey]);

  useEffect(() => {
    if (!prepStakeholderId || emailOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeStakeholderPrep();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prepStakeholderId, emailOpen, closeStakeholderPrep]);

  if (!prepStakeholderId) return null;

  const handleCopyAgenda = async () => {
    if (!brief) return;
    try {
      const md = formatStakeholderPrepMarkdown(brief);
      await navigator.clipboard.writeText(md);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleToggleTask = async (taskId: string, done: boolean) => {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: !done }),
    });
    if (res.ok) {
      triggerRefresh();
    }
  };

  const teamsTarget = brief
    ? resolveStakeholderTeamsInput(brief.stakeholder)
    : "";
  const teamsUrl = teamsTarget ? buildTeamsChatUrl(teamsTarget) : "";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={closeStakeholderPrep}
    >
      <div
        className="w-full max-w-lg h-full bg-[var(--bg-elevated)] border-l shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {brief ? `1:1 Prep — ${brief.stakeholder.title}` : "1:1 Prep"}
              </h2>
              {brief && (brief.stakeholder.meta.role || brief.stakeholder.meta.team) && (
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {[brief.stakeholder.meta.role, brief.stakeholder.meta.team]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {teamsUrl && (
              <a
                href={teamsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Teams
              </a>
            )}
            {brief && (
              <button
                type="button"
                onClick={() => setEmailOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </button>
            )}
            <button
              type="button"
              disabled={!brief}
              onClick={handleCopyAgenda}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-2.5 py-1 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Agenda
                </>
              )}
            </button>
            <button
              type="button"
              onClick={closeStakeholderPrep}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              Compiling 1:1 prep brief...
            </div>
          ) : !brief ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs text-[var(--text-muted)]">
                {errorMsg || "Stakeholder not found."}
              </p>
              <button
                type="button"
                onClick={triggerRefresh}
                className="px-3 py-1 rounded-md border text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* Open Tasks */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <CheckSquare className="w-3.5 h-3.5 text-indigo-500" />
                    Open Tasks ({brief.assignedTasks.length})
                  </h3>
                </div>
                {brief.assignedTasks.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] italic">
                    No open tasks assigned to {brief.stakeholder.title}.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {brief.assignedTasks.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-start gap-2.5 rounded-lg border bg-[var(--bg-card)] px-3 py-2"
                      >
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={() => handleToggleTask(t.id, t.done)}
                          className="mt-0.5 rounded border-zinc-400"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-[var(--text-primary)]">
                            {cleanTaskTitle(t.title)}
                          </p>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[var(--text-muted)]">
                            <span className="uppercase font-mono">{t.priority}</span>
                            {t.due_date && <span>Due {t.due_date}</span>}
                            {t.project_title && (
                              <span className="truncate">{t.project_title}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Pending Decisions */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-amber-500" />
                  Pending Decisions ({brief.pendingDecisions.length})
                </h3>
                {brief.pendingDecisions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] italic">
                    No pending decisions linked.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {brief.pendingDecisions.map((d) => (
                      <Link
                        key={d.id}
                        href={entityHref(d.id)}
                        onClick={closeStakeholderPrep}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-3 py-2 transition-colors"
                      >
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {d.title}
                        </span>
                        <StatusBadge status={d.status || "proposed"} />
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Recent Meeting Blockers & Risks */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <AlertOctagon className="w-3.5 h-3.5 text-rose-500" />
                  Recent Meeting Blockers &amp; Risks
                </h3>
                {brief.recentMeetings.every(
                  (m) => m.blockers.length === 0 && m.risks.length === 0
                ) ? (
                  <p className="text-xs text-[var(--text-muted)] italic">
                    No active blockers or risks in recent meetings.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {brief.recentMeetings
                      .filter(
                        (m) => m.blockers.length > 0 || m.risks.length > 0
                      )
                      .map((m) => (
                        <div
                          key={m.meeting.id}
                          className="rounded-lg border bg-[var(--bg-card)] p-3 space-y-1.5"
                        >
                          <Link
                            href={entityHref(m.meeting.id)}
                            onClick={closeStakeholderPrep}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)] hover:underline"
                          >
                            <CalendarDays className="w-3.5 h-3.5" />
                            {m.meeting.title}
                            {m.meeting.meta.date && (
                              <span className="text-[11px] text-[var(--text-muted)]">
                                ({m.meeting.meta.date})
                              </span>
                            )}
                          </Link>
                          <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                            {m.blockers.map((b, i) => (
                              <li key={`b-${i}`} className="flex gap-1.5">
                                <span className="text-rose-500 font-semibold shrink-0">
                                  Blocker:
                                </span>
                                <span>{b}</span>
                              </li>
                            ))}
                            {m.risks.map((r, i) => (
                              <li key={`r-${i}`} className="flex gap-1.5">
                                <span className="text-amber-500 font-semibold shrink-0">
                                  Risk:
                                </span>
                                <span>
                                  {r.risk}
                                  {r.impact ? ` (${r.impact})` : ""}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                  </div>
                )}
              </section>

              {/* Recent Mentions */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Link2 className="w-3.5 h-3.5 text-sky-500" />
                  Recent Mentions ({brief.recentMentions.length})
                </h3>
                {brief.recentMentions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] italic">
                    No recent backlinks.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {brief.recentMentions.slice(0, 6).map((link) => (
                      <Link
                        key={link.source_id}
                        href={entityHref(link.source_id)}
                        onClick={closeStakeholderPrep}
                        className="block rounded-lg border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-3 py-2 transition-colors"
                      >
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {link.source_title || link.source_id}
                        </div>
                        {link.context_snippet && (
                          <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                            {link.context_snippet}
                          </p>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {emailOpen && brief && (
        <StakeholderEmailModal
          stakeholderId={brief.stakeholder.id}
          initialBrief={brief}
          onClose={() => setEmailOpen(false)}
        />
      )}
    </div>
  );
}
