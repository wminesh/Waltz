"use client";

import React, { useMemo } from "react";
import type { Entity } from "@/lib/types";

interface AssigneeSelectProps {
  value: string;
  stakeholders: Entity[];
  onChange: (nextValue: string) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Shared stakeholder/assignee selector that resolves case-insensitive matches
 * to the canonical stakeholder title so `<select>` never falls back to "Unassigned".
 */
export function AssigneeSelect({
  value,
  stakeholders,
  onChange,
  ariaLabel = "Task owner",
  className = "rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[11px] text-rose-600 dark:text-rose-400",
}: AssigneeSelectProps) {
  const { canonicalValue, hasUnmatchedValue } = useMemo(() => {
    const trimmed = (value || "").trim();
    if (!trimmed) {
      return { canonicalValue: "", hasUnmatchedValue: false };
    }
    const lower = trimmed.toLowerCase();
    const match = stakeholders.find((s) => s.title.toLowerCase() === lower);
    if (match) {
      return { canonicalValue: match.title, hasUnmatchedValue: false };
    }
    return { canonicalValue: trimmed, hasUnmatchedValue: true };
  }, [value, stakeholders]);

  return (
    <select
      value={canonicalValue}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      className={className}
    >
      <option value="">Unassigned</option>
      {stakeholders.map((s) => (
        <option key={s.id} value={s.title}>
          {s.title}
        </option>
      ))}
      {hasUnmatchedValue && (
        <option value={canonicalValue}>{canonicalValue}</option>
      )}
    </select>
  );
}
