"use client";

import React, { useMemo } from "react";
import { SearchableCombobox } from "./SearchableCombobox";
import type { Entity } from "@/lib/types";

interface AssigneeSelectProps {
  value: string;
  stakeholders: Entity[];
  onChange: (nextValue: string) => void;
  ariaLabel?: string;
  className?: string;
  emptyOptionLabel?: string;
  placeholder?: string;
  allowEmpty?: boolean;
}

/**
 * Searchable typeahead stakeholder/assignee selector.
 * - Sorts existing stakeholders alphabetically.
 * - Resolves case-insensitive matches to the canonical stakeholder title.
 * - Restricts selections to existing stakeholders (plus "Unassigned").
 */
export function AssigneeSelect({
  value,
  stakeholders,
  onChange,
  ariaLabel = "Task owner",
  className = "rounded border bg-[var(--bg-inset)] px-1.5 py-0.5 text-[11px] text-rose-600 dark:text-rose-400",
  emptyOptionLabel = "Unassigned",
  placeholder = "Unassigned",
  allowEmpty = true,
}: AssigneeSelectProps) {
  const { canonicalValue, options } = useMemo(() => {
    const sorted = [...stakeholders].sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
    );
    const trimmed = (value || "").trim();
    const lower = trimmed.toLowerCase();
    const match = trimmed
      ? sorted.find((s) => s.title.toLowerCase() === lower)
      : undefined;

    return {
      canonicalValue: match ? match.title : trimmed,
      options: sorted.map((s) => ({
        value: s.title,
        label: s.title,
        searchText: [s.title, s.meta?.role, s.meta?.team]
          .filter(Boolean)
          .join(" "),
      })),
    };
  }, [value, stakeholders]);

  return (
    <SearchableCombobox
      value={canonicalValue}
      options={options}
      onChange={onChange}
      emptyOptionLabel={allowEmpty ? emptyOptionLabel : undefined}
      placeholder={placeholder}
      searchPlaceholder="Search stakeholder..."
      noMatchesLabel="No matching stakeholder"
      ariaLabel={ariaLabel}
      className={className}
    />
  );
}
