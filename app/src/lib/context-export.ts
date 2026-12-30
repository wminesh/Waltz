import { cleanTaskTitle } from "./parser";
import type { Entity, TaskItem } from "./types";

export type ContextExportMode = "full" | "concise";

export interface ProjectContextInput {
  project: Entity;
  parentProject?: Entity | null;
  slices?: Entity[];
  tasks?: TaskItem[];
  decisions?: Entity[];
  meetings?: Entity[];
}

export interface MeetingContextInput {
  meeting: Entity;
  project?: Entity | null;
  tasks?: TaskItem[];
  decisions?: Entity[];
}

function formatTaskLine(task: TaskItem): string {
  const checkbox = task.done ? "[x]" : "[ ]";
  const title = cleanTaskTitle(task.title);
  const details: string[] = [];
  if (task.assignee) details.push(`@${task.assignee}`);
  if (task.due_date) details.push(`due ${task.due_date}`);
  if (task.priority && task.priority !== "medium") {
    details.push(`${task.priority} priority`);
  }
  return details.length > 0
    ? `- ${checkbox} ${title} (${details.join(", ")})`
    : `- ${checkbox} ${title}`;
}

export function formatProjectContext(
  {
    project,
    parentProject,
    slices = [],
    tasks = [],
    decisions = [],
    meetings = [],
  }: ProjectContextInput,
  mode: ContextExportMode = "full"
): string {
  const lines: string[] = [`# Project: ${project.title}`];

  const metaParts: string[] = [];
  if (project.status) metaParts.push(`Status: ${project.status}`);
  if (mode === "full" && project.horizon) {
    metaParts.push(`Horizon: ${project.horizon}`);
  }
  if (project.quarter) metaParts.push(`Quarter: ${project.quarter}`);
  if (parentProject) metaParts.push(`Parent: ${parentProject.title}`);
  if (metaParts.length > 0) {
    lines.push(metaParts.join(" | "));
  }
  lines.push("");

  if (project.meta.summary?.trim()) {
    lines.push("## Summary");
    lines.push(project.meta.summary.trim());
    lines.push("");
  }

  if (mode === "full" && project.body.trim()) {
    lines.push("## Overview & Notes");
    lines.push(project.body.trim());
    lines.push("");
  }

  if (mode === "full" && slices.length > 0) {
    lines.push("## Slices");
    for (const s of slices) {
      const details = [s.status, s.quarter].filter(Boolean).join(", ");
      const summary = s.meta.summary?.trim() ? ` — ${s.meta.summary.trim()}` : "";
      lines.push(
        `- **${s.title}**${details ? ` (${details})` : ""}${summary}`
      );
    }
    lines.push("");
  }

  const openTasks = tasks.filter((t) => !t.done);
  const doneTasks = tasks.filter((t) => t.done);

  if (mode === "full") {
    if (tasks.length > 0) {
      lines.push(`## Tasks (${openTasks.length} open, ${doneTasks.length} done)`);
      for (const t of openTasks) lines.push(formatTaskLine(t));
      for (const t of doneTasks) lines.push(formatTaskLine(t));
      lines.push("");
    }
  } else if (openTasks.length > 0) {
    lines.push(`## Open Tasks (${openTasks.length})`);
    for (const t of openTasks) lines.push(formatTaskLine(t));
    lines.push("");
  }

  if (decisions.length > 0) {
    lines.push("## Decisions");
    for (const d of decisions) {
      const status = d.status || "proposed";
      const summary =
        d.meta.decision?.trim() && d.meta.decision.trim() !== d.title.trim()
          ? ` — ${d.meta.decision.trim()}`
          : "";
      lines.push(`- **${d.title}** [${status}]${summary}`);
    }
    lines.push("");
  }

  if (mode === "full" && meetings.length > 0) {
    lines.push("## Linked Meetings");
    const sortedMeetings = [...meetings].sort((a, b) => {
      const da = a.meta.date || a.created_at.slice(0, 10);
      const db = b.meta.date || b.created_at.slice(0, 10);
      return db.localeCompare(da);
    });
    for (const m of sortedMeetings) {
      const dateStr = m.meta.date || m.created_at.slice(0, 10);
      const summary = m.meta.summary?.trim() ? ` — ${m.meta.summary.trim()}` : "";
      lines.push(`- **${m.title}** (${dateStr})${summary}`);
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function formatMeetingContext(
  { meeting, project, tasks = [], decisions = [] }: MeetingContextInput,
  mode: ContextExportMode = "full"
): string {
  const lines: string[] = [`# Meeting: ${meeting.title}`];

  const metaParts: string[] = [];
  const dateStr = meeting.meta.date || meeting.created_at.slice(0, 10);
  if (dateStr) metaParts.push(`Date: ${dateStr}`);
  if (mode === "full" && meeting.meta.duration) {
    metaParts.push(`Duration: ${meeting.meta.duration}`);
  }
  if (project) metaParts.push(`Project: ${project.title}`);
  if (meeting.meta.attendees && meeting.meta.attendees.length > 0) {
    metaParts.push(`Attendees: ${meeting.meta.attendees.join(", ")}`);
  }
  if (metaParts.length > 0) {
    lines.push(metaParts.join(" | "));
  }
  lines.push("");

  if (meeting.meta.summary?.trim()) {
    lines.push("## Summary");
    lines.push(meeting.meta.summary.trim());
    lines.push("");
  }

  if (meeting.meta.keyOutcomes && meeting.meta.keyOutcomes.length > 0) {
    lines.push("## Key Outcomes");
    for (const o of meeting.meta.keyOutcomes) {
      lines.push(`- ${o}`);
    }
    lines.push("");
  }

  if (meeting.meta.blockers && meeting.meta.blockers.length > 0) {
    lines.push("## Blockers");
    for (const b of meeting.meta.blockers) {
      lines.push(`- ${b}`);
    }
    lines.push("");
  }

  const openTasks = tasks.filter((t) => !t.done);
  const doneTasks = tasks.filter((t) => t.done);

  if (mode === "full") {
    if (tasks.length > 0) {
      lines.push(`## Action Items (${openTasks.length} open, ${doneTasks.length} done)`);
      for (const t of openTasks) lines.push(formatTaskLine(t));
      for (const t of doneTasks) lines.push(formatTaskLine(t));
      lines.push("");
    }
  } else if (openTasks.length > 0) {
    lines.push(`## Open Action Items (${openTasks.length})`);
    for (const t of openTasks) lines.push(formatTaskLine(t));
    lines.push("");
  }

  if (decisions.length > 0) {
    lines.push("## Decisions");
    for (const d of decisions) {
      const status = d.status || "proposed";
      const summary =
        d.meta.decision?.trim() && d.meta.decision.trim() !== d.title.trim()
          ? ` — ${d.meta.decision.trim()}`
          : "";
      lines.push(`- **${d.title}** [${status}]${summary}`);
    }
    lines.push("");
  }

  if (mode === "full") {
    if (meeting.meta.risks && meeting.meta.risks.length > 0) {
      lines.push("## Risks");
      for (const r of meeting.meta.risks) {
        lines.push(`- ${r.risk}${r.impact ? ` (Impact: ${r.impact})` : ""}`);
      }
      lines.push("");
    }

    if (meeting.meta.dependencies && meeting.meta.dependencies.length > 0) {
      lines.push("## Dependencies");
      for (const dep of meeting.meta.dependencies) {
        lines.push(
          `- ${dep.dependency}${dep.affects ? ` (Affects: ${dep.affects})` : ""}`
        );
      }
      lines.push("");
    }

    if (
      meeting.meta.workingAgreements &&
      meeting.meta.workingAgreements.length > 0
    ) {
      lines.push("## Working Agreements");
      for (const w of meeting.meta.workingAgreements) {
        const prefix = w.id ? `${w.id}: ` : "";
        const notes = w.notes ? ` — ${w.notes}` : "";
        lines.push(`- ${prefix}${w.agreement}${notes}`);
      }
      lines.push("");
    }

    if (
      meeting.meta.optionsDiscussed &&
      meeting.meta.optionsDiscussed.length > 0
    ) {
      lines.push("## Options Discussed");
      for (const opt of meeting.meta.optionsDiscussed) {
        const details = [
          opt.pros ? `Pros: ${opt.pros}` : "",
          opt.cons ? `Cons: ${opt.cons}` : "",
          opt.constraints ? `Constraints: ${opt.constraints}` : "",
        ]
          .filter(Boolean)
          .join(" | ");
        lines.push(`- **${opt.option}**${details ? ` (${details})` : ""}`);
      }
      lines.push("");
    }

    if (meeting.body.trim()) {
      lines.push("## Notes");
      lines.push(meeting.body.trim());
      lines.push("");
    }
  }

  return lines.join("\n").trim();
}
