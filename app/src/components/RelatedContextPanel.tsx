import { entityHref } from "@/lib/static-mode";
import React from "react";
import Link from "next/link";
import type { EntityType, RelatedContextItem } from "@/lib/types";
import { EntityTypeBadge } from "./EntityBadge";
import { ArrowUpRight, Plus, Sparkles } from "lucide-react";

export function RelatedContextPanel({
  items,
  onInsertLink,
}: {
  items: RelatedContextItem[];
  onInsertLink?: (title: string) => void;
}) {
  return (
    <div className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)] flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          Related Context ({items.length})
        </h3>
        <span className="text-[11px] font-mono text-[var(--text-muted)]">
          2-hop &amp; #tags
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          No indirect connections yet. Link to people, projects, or #tags to
          surface 2-hop context automatically.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-md border bg-[var(--bg-inset)]/60 p-3 hover:border-[var(--border-strong)] transition-colors group"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <Link
                  href={entityHref(item.id)}
                  className="flex items-center gap-2 min-w-0 flex-1"
                >
                  <EntityTypeBadge type={item.type as EntityType} />
                  <span className="text-sm font-medium text-[var(--text-primary)] truncate group-hover:text-[var(--accent-text)] transition-colors">
                    {item.title}
                  </span>
                </Link>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onInsertLink && (
                    <button
                      type="button"
                      onClick={() => onInsertLink(item.title)}
                      title={`Insert [[${item.title}]]`}
                      className="inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      Link
                    </button>
                  )}
                  <Link href={entityHref(item.id)}>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  </Link>
                </div>
              </div>
              {item.reasons.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {item.reasons.map((reason) => (
                    <span
                      key={reason}
                      className="rounded border bg-[var(--bg-card)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                    >
                      {reason}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
