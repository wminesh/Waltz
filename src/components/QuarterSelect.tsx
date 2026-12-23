"use client";

import React, { useMemo } from "react";
import { getRollingQuarters, normalizeQuarter } from "@/lib/quarters";

interface QuarterSelectProps {
  value: string;
  onChange: (nextQuarter: string) => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * Dynamic rolling 4-quarter selector (using `getRollingQuarters`), always
 * preserving any custom/historical quarter currently assigned to the entity.
 */
export function QuarterSelect({
  value,
  onChange,
  className = "rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs",
  ariaLabel = "Quarter",
}: QuarterSelectProps) {
  const normalizedValue = normalizeQuarter(value);

  const options = useMemo(() => {
    const rolling = getRollingQuarters(new Date(), 4);
    const list = [...rolling];
    if (
      normalizedValue &&
      normalizedValue !== "unscheduled" &&
      !list.includes(normalizedValue)
    ) {
      list.unshift(normalizedValue);
    }
    return list;
  }, [normalizedValue]);

  return (
    <select
      value={normalizedValue}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      className={className}
    >
      {options.map((q) => (
        <option key={q} value={q}>
          {q}
        </option>
      ))}
      <option value="unscheduled">Unscheduled</option>
    </select>
  );
}
