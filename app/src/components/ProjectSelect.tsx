"use client";

import React, { useMemo } from "react";
import { groupProjectsWithSlices } from "@/lib/project-filter";
import { SearchableCombobox } from "./SearchableCombobox";
import type { Entity } from "@/lib/types";

interface ProjectSelectProps {
  value: string;
  projects: Entity[];
  onChange: (nextProjectId: string) => void;
  ariaLabel?: string;
  className?: string;
  emptyOptionLabel?: string;
  placeholder?: string;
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
}: ProjectSelectProps) {
  const options = useMemo(() => {
    const grouped = groupProjectsWithSlices(projects);
    return grouped.map(({ project, isSlice, parentTitle }) => ({
      value: project.id,
      label: isSlice ? `↳ ${project.title}` : project.title,
      indent: isSlice,
      searchText: parentTitle
        ? `${parentTitle} ${project.title}`
        : project.title,
    }));
  }, [projects]);

  return (
    <SearchableCombobox
      value={value}
      options={options}
      onChange={onChange}
      emptyOptionLabel={emptyOptionLabel}
      placeholder={placeholder}
      searchPlaceholder="Search project..."
      noMatchesLabel="No matching project"
      ariaLabel={ariaLabel}
      className={className}
    />
  );
}
