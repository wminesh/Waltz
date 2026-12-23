"use client";

import React, { useMemo } from "react";
import {
  groupProjectsWithSlices,
  NO_PROJECT_FILTER,
} from "@/lib/project-filter";
import type { Entity } from "@/lib/types";

interface ProjectFilterSelectProps {
  projects: Entity[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  includeNoProject?: boolean;
  allLabel?: string;
  noProjectLabel?: string;
}

export function ProjectFilterSelect({
  projects,
  value,
  onChange,
  className = "rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs",
  includeNoProject = true,
  allLabel = "All Projects",
  noProjectLabel = "No Project",
}: ProjectFilterSelectProps) {
  const grouped = useMemo(() => groupProjectsWithSlices(projects), [projects]);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Filter by project or thin slice"
      className={className}
    >
      <option value="">{allLabel}</option>
      {includeNoProject && (
        <option value={NO_PROJECT_FILTER}>{noProjectLabel}</option>
      )}
      {grouped.map(({ project, isSlice }) => (
        <option key={project.id} value={project.id}>
          {isSlice ? `\u00A0\u00A0↳ ${project.title}` : project.title}
        </option>
      ))}
    </select>
  );
}
