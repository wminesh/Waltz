import { entityHref } from "@/lib/static-mode";
import React from "react";
import Link from "next/link";
import type { EntityLink, EntityType } from "@/lib/types";
import { EntityTypeBadge } from "./EntityBadge";
import { ArrowUpRight } from "lucide-react";

export function BacklinksPanel({
  backlinks,
  title = "Backlinks",
  emptyMessage,
}: {
  backlinks: EntityLink[];
  title?: string;
  emptyMessage?: string;
}) {
  return (
    <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
          {title} ({backlinks.length})
        </h3>
        <span className="text-[11px] font-mono text-[var(--text-muted)]">
          [[links]]
        </span>
      </div>

      {backlinks.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          {emptyMessage || (
            <>
              Nothing links here yet. Mention this item using{" "}
              <code className="px-1 py-0.5 rounded border bg-[var(--bg-inset)] font-mono text-[11px]">
                [[Title]]
              </code>{" "}
              in any capture, meeting, or note.
            </>
          )}
        </p>
      ) : (
        <div className="space-y-2">
          {backlinks.map((bl) => (
            <Link
              key={bl.source_id}
              href={entityHref(bl.source_id)}
              className="block rounded-md border bg-[var(--bg-inset)]/60 p-3 hover:border-[var(--border-strong)] transition-colors group"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  {bl.source_type && (
                    <EntityTypeBadge type={bl.source_type as EntityType} />
                  )}
                  <span className="text-sm font-medium text-[var(--text-primary)] truncate group-hover:text-[var(--accent-text)] transition-colors">
                    {bl.source_title}
                  </span>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              </div>
              {bl.context_snippet && (
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {bl.context_snippet}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
