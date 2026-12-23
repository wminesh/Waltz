"use client";

import React from "react";
import Link from "next/link";
import { BellOff, Clock } from "lucide-react";

export interface AttentionNudge {
  key: string;
  kind: "stale_project" | "stale_capture" | "blocker";
  label: string;
  detail: string;
  href: string;
}

interface AttentionNudgesStripProps {
  nudges: AttentionNudge[];
  onSnooze: (nudgeKey: string) => void;
}

export function AttentionNudgesStrip({
  nudges,
  onSnooze,
}: AttentionNudgesStripProps) {
  if (nudges.length === 0) return null;

  return (
    <section className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-600 dark:text-amber-400">
          <Clock className="w-3.5 h-3.5" />
          <span>Needs Attention ({nudges.length})</span>
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          Stale projects (&gt;14d), aging inbox (&gt;7d) &amp; blockers
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {nudges.slice(0, 6).map((nudge) => (
          <div
            key={nudge.key}
            className="inline-flex items-center gap-2 rounded-md border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs shadow-[var(--shadow-sm)]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                nudge.kind === "blocker"
                  ? "bg-rose-500"
                  : nudge.kind === "stale_project"
                    ? "bg-amber-500"
                    : "bg-sky-500"
              }`}
            />
            <Link
              href={nudge.href}
              className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate max-w-[200px]"
            >
              {nudge.label}
            </Link>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">
              {nudge.detail}
            </span>
            <button
              type="button"
              onClick={() => onSnooze(nudge.key)}
              title="Snooze for 7 days"
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <BellOff className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
