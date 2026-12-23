import type { Entity } from "./types";

/**
 * Convert a Teams deep-link URL or a Teams email/UPN into a clickable
 * Microsoft Teams chat URL, optionally pre-filling a reminder message.
 */
export function buildTeamsChatUrl(
  rawInput?: string,
  message?: string
): string | null {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const host = url.hostname.toLowerCase();
      const isTeamsHost =
        host === "teams.microsoft.com" ||
        host.endsWith(".teams.microsoft.com");
      if (message && isTeamsHost && !url.searchParams.has("message")) {
        url.searchParams.set("message", message);
      }
      return url.toString();
    } catch {
      return null;
    }
  }

  const params = new URLSearchParams({ users: trimmed });
  if (message) {
    params.set("message", message);
  }
  return `https://teams.microsoft.com/l/chat/0/0?${params.toString()}`;
}

export function resolveStakeholderTeamsInput(stakeholder: Entity): string {
  return (stakeholder.meta.teamsLink || stakeholder.meta.email || "").trim();
}

export function findStakeholderByName(
  stakeholders: Entity[],
  name?: string
): Entity | undefined {
  const key = (name || "").trim().toLowerCase();
  if (!key) return undefined;
  return stakeholders.find((s) => s.title.trim().toLowerCase() === key);
}
