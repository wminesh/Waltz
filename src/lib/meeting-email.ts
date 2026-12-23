import { cleanTaskTitle } from "./parser";
import { findStakeholderByName, resolveStakeholderTeamsInput } from "./teams";
import type { Entity, TaskItem } from "./types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function stripMarkdownForPlainText(text: string): string {
  return text
    .replace(/\[\[([^[\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
}

export function extractEmailFromTeamsInput(raw?: string): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const users = url.searchParams.get("users") || "";
      const first = users
        .split(",")
        .map((s) => s.trim())
        .find((s) => EMAIL_RE.test(s));
      return first || null;
    } catch {
      return null;
    }
  }

  if (EMAIL_RE.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function resolveMeetingAttendeeEmails(
  attendees: string[] | undefined,
  stakeholders: Entity[]
): string[] {
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const name of attendees || []) {
    const stk = findStakeholderByName(stakeholders, name);
    if (!stk) continue;
    const email = extractEmailFromTeamsInput(resolveStakeholderTeamsInput(stk));
    if (email && !seen.has(email.toLowerCase())) {
      seen.add(email.toLowerCase());
      emails.push(email);
    }
  }
  return emails;
}

export function buildMeetingUpdateBrief(params: {
  meeting: Entity;
  tasks: TaskItem[];
}): { subject: string; body: string } {
  const { meeting, tasks } = params;
  const dateStr = meeting.meta.date || meeting.created_at.slice(0, 10);
  const subject = `Meeting Update: ${meeting.title} (${dateStr})`;

  const sections: string[] = [];
  sections.push(`Hi team,\n\nHere is a brief update from "${meeting.title}" (${dateStr}):`);

  const outcomes = meeting.meta.keyOutcomes || [];
  if (outcomes.length > 0) {
    sections.push(
      "KEY OUTCOMES\n" +
        outcomes.map((o) => `- ${stripMarkdownForPlainText(o)}`).join("\n")
    );
  } else if (meeting.meta.summary) {
    sections.push("SUMMARY\n" + stripMarkdownForPlainText(meeting.meta.summary));
  }

  if (tasks.length > 0) {
    const lines = tasks.map((t) => {
      const title = stripMarkdownForPlainText(cleanTaskTitle(t.title));
      const meta: string[] = [];
      if (t.assignee) meta.push(`Owner: ${t.assignee}`);
      if (t.due_date) meta.push(`Due: ${t.due_date}`);
      const statusPrefix = t.done ? "[Done] " : "";
      const suffix = meta.length > 0 ? ` (${meta.join(", ")})` : "";
      return `- ${statusPrefix}${title}${suffix}`;
    });
    sections.push("ACTION ITEMS\n" + lines.join("\n"));
  }

  const deps = meeting.meta.dependencies || [];
  if (deps.length > 0) {
    sections.push(
      "DEPENDENCIES\n" +
        deps
          .map(
            (d) =>
              `- ${stripMarkdownForPlainText(d.dependency)}${d.affects ? ` (Affects: ${stripMarkdownForPlainText(d.affects)})` : ""}`
          )
          .join("\n")
    );
  }

  sections.push("Best,");

  return {
    subject,
    body: sections.join("\n\n"),
  };
}

export function buildMailtoUrl(params: {
  to: string[];
  cc?: string[];
  subject: string;
  body: string;
}): string {
  const recipients = params.to.map((e) => e.trim()).filter(Boolean).join(",");
  const ccList = (params.cc || []).map((e) => e.trim()).filter(Boolean).join(",");
  // Use encodeURIComponent instead of URLSearchParams so spaces are %20 (not +).
  const parts: string[] = [];
  if (ccList) parts.push(`cc=${encodeURIComponent(ccList)}`);
  parts.push(`subject=${encodeURIComponent(params.subject)}`);
  parts.push(`body=${encodeURIComponent(params.body)}`);
  return `mailto:${recipients}?${parts.join("&")}`;
}
