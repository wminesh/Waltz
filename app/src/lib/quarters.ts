import type { Entity } from "./types";

interface ParsedQuarter {
  year: number;
  quarter: number;
  label: string;
}

/**
 * Parse strings like "Q4 2026", "2026-Q4", "2026 Q4", or "Q4-2026"
 * into a canonical { year, quarter, label: "Q4 2026" }.
 */
export function parseQuarter(raw: string | undefined | null): ParsedQuarter | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || s.toLowerCase() === "unscheduled") return null;

  // Match "Q1 2027" or "Q1-2027" or "q1 2027"
  const qFirst = s.match(/^q([1-4])[\s-]+(\d{4})$/i);
  if (qFirst) {
    const quarter = Number(qFirst[1]);
    const year = Number(qFirst[2]);
    return { year, quarter, label: `Q${quarter} ${year}` };
  }

  // Match "2026-Q4" or "2026 Q4"
  const yFirst = s.match(/^(\d{4})[\s-]+q([1-4])$/i);
  if (yFirst) {
    const year = Number(yFirst[1]);
    const quarter = Number(yFirst[2]);
    return { year, quarter, label: `Q${quarter} ${year}` };
  }

  return null;
}

/**
 * Normalize a quarter string to "QN YYYY" (or "unscheduled" if empty).
 * Non-standard non-empty strings are preserved as trimmed.
 */
export function normalizeQuarter(raw: string | undefined | null): string {
  if (!raw || !raw.trim() || raw.trim().toLowerCase() === "unscheduled") {
    return "unscheduled";
  }
  const parsed = parseQuarter(raw);
  return parsed ? parsed.label : raw.trim();
}

/**
 * Generate `count` consecutive quarters starting from the quarter of `now`.
 */
export function getRollingQuarters(now: Date = new Date(), count = 4): string[] {
  const startMonth = now.getMonth(); // 0..11
  let q = Math.floor(startMonth / 3) + 1; // 1..4
  let y = now.getFullYear();

  const result: string[] = [];
  for (let i = 0; i < count; i++) {
    result.push(`Q${q} ${y}`);
    q += 1;
    if (q > 4) {
      q = 1;
      y += 1;
    }
  }
  return result;
}

/**
 * Build the ordered list of Roadmap quarter columns:
 * rolling 4 quarters + any extra normalized quarters from projects, sorted chronologically,
 * followed by "unscheduled".
 */
export function buildRoadmapQuarters(
  projects: Entity[],
  now: Date = new Date()
): string[] {
  const rolling = getRollingQuarters(now, 4);
  const seen = new Set<string>(rolling);
  const customNonParsed: string[] = [];

  for (const p of projects) {
    const norm = normalizeQuarter(p.quarter);
    if (norm === "unscheduled") continue;
    if (!seen.has(norm)) {
      seen.add(norm);
      if (!parseQuarter(norm)) {
        customNonParsed.push(norm);
      }
    }
  }

  const parsedQuarters = Array.from(seen)
    .map((label) => ({ label, parsed: parseQuarter(label) }))
    .filter((item): item is { label: string; parsed: ParsedQuarter } =>
      Boolean(item.parsed)
    )
    .sort((a, b) =>
      a.parsed.year !== b.parsed.year
        ? a.parsed.year - b.parsed.year
        : a.parsed.quarter - b.parsed.quarter
    )
    .map((item) => item.label);

  return [...parsedQuarters, ...customNonParsed.sort(), "unscheduled"];
}
