"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { EntityBriefing } from "@/lib/types";
import { EntityTypeBadge, StatusBadge } from "./EntityBadge";
import {
  Check,
  CheckSquare,
  Copy,
  FileText,
  FolderKanban,
  Scale,
  Users,
  X,
} from "lucide-react";

export function BriefingDrawer({
  entityId,
  onClose,
}: {
  entityId: string | null;
  onClose: () => void;
}) {
  const [briefing, setBriefing] = useState<EntityBriefing | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!entityId) {
      setBriefing(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/graph/briefing?id=${encodeURIComponent(entityId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) {
          setBriefing(data?.briefing || null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entityId]);

  if (!entityId) return null;

  const handleCopy = async () => {
    if (!briefing) return;
    await navigator.clipboard.writeText(briefing.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[var(--bg-elevated)] border-l shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
            <h2 className="text-sm font-semibold truncate">
              {briefing ? `Briefing: ${briefing.entity.title}` : "Briefing"}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {briefing && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md border bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-hover)]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Markdown
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Close briefing"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {loading && (
            <p className="text-[var(--text-muted)]">Gathering 1–2 hop context…</p>
          )}

          {!loading && !briefing && (
            <p className="text-[var(--text-muted)]">
              Could not load briefing for this item.
            </p>
          )}

          {!loading && briefing && (
            <>
              <div className="flex items-center gap-2 flex-wrap">
                <EntityTypeBadge type={briefing.entity.type} />
                {briefing.entity.status && (
                  <StatusBadge status={briefing.entity.status} />
                )}
                {briefing.entity.meta.role && (
                  <span className="text-[var(--text-muted)]">
                    {briefing.entity.meta.role}
                  </span>
                )}
                {briefing.entity.meta.date && (
                  <span className="text-[var(--text-muted)]">
                    {briefing.entity.meta.date}
                  </span>
                )}
              </div>

              <section className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <FolderKanban className="w-3.5 h-3.5" />
                  Linked Projects ({briefing.projects.length})
                </h3>
                {briefing.projects.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No linked projects.</p>
                ) : (
                  <div className="space-y-1.5">
                    {briefing.projects.map((p) => (
                      <Link
                        key={p.id}
                        href={`/entity/${p.id}`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-[var(--bg-card)] px-3 py-2 hover:border-indigo-500/40"
                      >
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {p.title}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.status && <StatusBadge status={p.status} />}
                          {p.horizon && (
                            <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] uppercase text-indigo-600 dark:text-indigo-300">
                              {p.horizon}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5" />
                  Decisions ({briefing.decisions.length})
                </h3>
                {briefing.decisions.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No linked decisions.</p>
                ) : (
                  <div className="space-y-1.5">
                    {briefing.decisions.map((d) => (
                      <Link
                        key={d.id}
                        href={`/entity/${d.id}`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-[var(--bg-card)] px-3 py-2 hover:border-indigo-500/40"
                      >
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {d.title}
                        </span>
                        {d.status && <StatusBadge status={d.status} />}
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5" />
                  Open Tasks ({briefing.openTasks.length})
                </h3>
                {briefing.openTasks.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No open tasks.</p>
                ) : (
                  <div className="space-y-1.5">
                    {briefing.openTasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-lg border bg-[var(--bg-card)] px-3 py-2 space-y-1"
                      >
                        <div className="font-medium text-[var(--text-primary)]">
                          {t.title}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-[10px] text-[var(--text-muted)]">
                          <span className="uppercase">{t.priority}</span>
                          {t.assignee && <span>· {t.assignee}</span>}
                          {t.due_date && <span>· due {t.due_date}</span>}
                          {t.project_title && <span>· {t.project_title}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Recent Meetings ({briefing.recentMeetings.length})
                </h3>
                {briefing.recentMeetings.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No recent meetings.</p>
                ) : (
                  <div className="space-y-1.5">
                    {briefing.recentMeetings.map((m) => (
                      <Link
                        key={m.id}
                        href={`/entity/${m.id}`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-[var(--bg-card)] px-3 py-2 hover:border-indigo-500/40"
                      >
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {m.title}
                        </span>
                        {m.date && (
                          <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                            {m.date}
                          </span>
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
    </div>
  );
}
