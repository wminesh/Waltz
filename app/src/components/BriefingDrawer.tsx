"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useEffect, useRef, useState } from "react";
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
  const [loadedEntityId, setLoadedEntityId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loading = Boolean(entityId) && loadedEntityId !== entityId;
  const activeBriefing =
    entityId && loadedEntityId === entityId ? briefing : null;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!entityId) return;
    const controller = new AbortController();
    fetch(`/api/graph/briefing?id=${encodeURIComponent(entityId)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) {
          setBriefing(data?.briefing || null);
          setLoadedEntityId(entityId);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setBriefing(null);
          setLoadedEntityId(entityId);
        }
      });
    return () => controller.abort();
  }, [entityId]);

  useEffect(() => {
    if (!entityId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entityId, onClose]);

  if (!entityId) return null;

  const handleCopy = async () => {
    if (!activeBriefing) return;
    try {
      await navigator.clipboard.writeText(activeBriefing.markdown);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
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
              {activeBriefing
                ? `Briefing: ${activeBriefing.entity.title}`
                : "Briefing"}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeBriefing && (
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
            <p className="text-[var(--text-muted)]">
              Gathering 1–2 hop context…
            </p>
          )}

          {!loading && !activeBriefing && (
            <p className="text-[var(--text-muted)]">
              Could not load briefing for this item.
            </p>
          )}

          {!loading && activeBriefing && (
            <>
              <div className="flex items-center gap-2 flex-wrap">
                <EntityTypeBadge type={activeBriefing.entity.type} />
                {activeBriefing.entity.status && (
                  <StatusBadge status={activeBriefing.entity.status} />
                )}
                {activeBriefing.entity.meta.role && (
                  <span className="text-[var(--text-muted)]">
                    {activeBriefing.entity.meta.role}
                  </span>
                )}
                {activeBriefing.entity.meta.date && (
                  <span className="text-[var(--text-muted)]">
                    {activeBriefing.entity.meta.date}
                  </span>
                )}
              </div>

              <section className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <FolderKanban className="w-3.5 h-3.5" />
                  Linked Projects ({activeBriefing.projects.length})
                </h3>
                {activeBriefing.projects.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No linked projects.</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeBriefing.projects.map((p) => (
                      <Link
                        key={p.id}
                        href={entityHref(p.id)}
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
                  Decisions ({activeBriefing.decisions.length})
                </h3>
                {activeBriefing.decisions.length === 0 ? (
                  <p className="text-[var(--text-muted)]">
                    No linked decisions.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeBriefing.decisions.map((d) => (
                      <Link
                        key={d.id}
                        href={entityHref(d.id)}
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
                  Open Tasks ({activeBriefing.openTasks.length})
                </h3>
                {activeBriefing.openTasks.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No open tasks.</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeBriefing.openTasks.map((t) => (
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
                  Recent Meetings ({activeBriefing.recentMeetings.length})
                </h3>
                {activeBriefing.recentMeetings.length === 0 ? (
                  <p className="text-[var(--text-muted)]">No recent meetings.</p>
                ) : (
                  <div className="space-y-1.5">
                    {activeBriefing.recentMeetings.map((m) => (
                      <Link
                        key={m.id}
                        href={entityHref(m.id)}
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
