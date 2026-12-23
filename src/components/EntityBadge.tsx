import type { EntityType } from "@/lib/types";

export const ENTITY_TYPE_CONFIG: Record<
  EntityType,
  { label: string; colorClass: string; dotColor: string }
> = {
  capture: {
    label: "Capture",
    colorClass:
      "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dotColor: "#a1a1aa",
  },
  project: {
    label: "Project",
    colorClass:
      "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dotColor: "#6366f1",
  },
  meeting: {
    label: "Meeting",
    colorClass:
      "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dotColor: "#10b981",
  },
  decision: {
    label: "Decision",
    colorClass:
      "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dotColor: "#f59e0b",
  },
  stakeholder: {
    label: "Stakeholder",
    colorClass:
      "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dotColor: "#f43f5e",
  },
  note: {
    label: "Note",
    colorClass:
      "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dotColor: "#0ea5e9",
  },
};

export function EntityTypeBadge({ type }: { type: EntityType }) {
  const cfg = ENTITY_TYPE_CONFIG[type] || ENTITY_TYPE_CONFIG.note;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] font-medium rounded border ${cfg.colorClass}`}
    >
      <span
        className="w-1.5 h-1.5 rounded-[2px] shrink-0"
        style={{ backgroundColor: cfg.dotColor }}
      />
      <span>{cfg.label}</span>
    </span>
  );
}

const STATUS_STYLES: Record<string, { chip: string; dot: string }> = {
  idea: {
    chip: "bg-[var(--bg-inset)] text-[var(--text-muted)] border-[var(--border)]",
    dot: "bg-[var(--text-muted)]",
  },
  planned: {
    chip: "bg-[var(--status-info-soft)] text-[var(--status-info)] border-transparent",
    dot: "bg-[var(--status-info)]",
  },
  in_progress: {
    chip: "bg-[var(--accent-soft)] text-[var(--accent-text)] border-transparent",
    dot: "bg-[var(--accent-text)]",
  },
  blocked: {
    chip: "bg-[var(--status-danger-soft)] text-[var(--status-danger)] border-transparent",
    dot: "bg-[var(--status-danger)]",
  },
  shipped: {
    chip: "bg-[var(--status-success-soft)] text-[var(--status-success)] border-transparent",
    dot: "bg-[var(--status-success)]",
  },
  proposed: {
    chip: "bg-[var(--status-warning-soft)] text-[var(--status-warning)] border-transparent",
    dot: "bg-[var(--status-warning)]",
  },
  accepted: {
    chip: "bg-[var(--status-success-soft)] text-[var(--status-success)] border-transparent",
    dot: "bg-[var(--status-success)]",
  },
  superseded: {
    chip: "bg-[var(--bg-inset)] text-[var(--text-muted)] border-[var(--border)]",
    dot: "bg-[var(--text-muted)]",
  },
  revisited: {
    chip: "bg-[var(--status-warning-soft)] text-[var(--status-warning)] border-transparent",
    dot: "bg-[var(--status-warning)]",
  },
  unprocessed: {
    chip: "bg-[var(--status-warning-soft)] text-[var(--status-warning)] border-transparent",
    dot: "bg-[var(--status-warning)]",
  },
  processed: {
    chip: "bg-[var(--status-success-soft)] text-[var(--status-success)] border-transparent",
    dot: "bg-[var(--status-success)]",
  },
  archived: {
    chip: "bg-[var(--bg-inset)] text-[var(--text-muted)] border-[var(--border)]",
    dot: "bg-[var(--text-muted)]",
  },
};

export function StatusBadge({ status }: { status?: string }) {
  if (!status) return null;
  const style = STATUS_STYLES[status] || {
    chip: "bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border)]",
    dot: "bg-[var(--text-muted)]",
  };
  const label = status.replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] font-medium rounded border capitalize ${style.chip}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
      <span>{label}</span>
    </span>
  );
}
