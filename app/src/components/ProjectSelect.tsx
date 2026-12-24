"use client";

import React, { useMemo } from "react";
import { groupProjectsWithSlices } from "@/lib/project-filter";
import { SearchableCombobox, type ComboboxOption } from "./SearchableCombobox";
import type { Entity } from "@/lib/types";

type ProjectOptionInput = Pick<Entity, "id" | "title"> & {
  meta?: Pick<Entity["meta"], "parentProjectId">;
};

interface ProjectSelectProps {
  value: string;
  projects: ProjectOptionInput[];
  onChange: (nextProjectId: string) => void;
  ariaLabel?: string;
  className?: string;
  emptyOptionLabel?: string;
  placeholder?: string;
  allowEmpty?: boolean;
  disabled?: boolean;
  extraOptions?: ComboboxOption[];
}

/**
 * Searchable typeahead project & thin-slice selector.
 * Projects and their child slices are sorted alphabetically via `groupProjectsWithSlices`.
 */
export function ProjectSelect({
  value,
  projects,
  onChange,
  ariaLabel = "Project",
  className = "rounded border bg-[var(--bg-inset)] px-2 py-1 text-xs",
  emptyOptionLabel = "No Project",
  placeholder = "No Project",
  allowEmpty = true,
  disabled = false,
  extraOptions,
}: ProjectSelectProps) {
  const options = useMemo(() => {
    const normalized = projects.map((p) => ({
      ...p,
      meta: p.meta ?? {},
    })) as Entity[];
    const grouped = groupProjectsWithSlices(normalized);
    const mapped: ComboboxOption[] = grouped.map(
      ({ project, isSlice, parentTitle }) => ({
        value: project.id,
        label: isSlice ? `↳ ${project.title}` : project.title,
        indent: isSlice,
        searchText: parentTitle
          ? `${parentTitle} ${project.title}`
          : project.title,
      })
    );
    if (extraOptions && extraOptions.length > 0) {
      mapped.push(...extraOptions);
    }
    return mapped;
  }, [projects, extraOptions]);

  return (
    <SearchableCombobox
      value={value}
      options={options}
      onChange={onChange}
      emptyOptionLabel={allowEmpty ? emptyOptionLabel : undefined}
      placeholder={placeholder}
      searchPlaceholder="Search project..."
      noMatchesLabel="No matching project"
      ariaLabel={ariaLabel}
      className={className}
      disabled={disabled}
    />
  );
}
