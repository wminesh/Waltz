import type { StakeholderPrepBrief } from "./types";

/**
 * Formats a Stakeholder 1:1 Prep Brief into a copy-ready Markdown / Teams agenda.
 */
export function formatStakeholderPrepMarkdown(
  brief: StakeholderPrepBrief
): string {
  const lines: string[] = [];
  const roleTeam = [brief.stakeholder.meta.role, brief.stakeholder.meta.team]
    .filter(Boolean)
    .join(" · ");

  lines.push(`# 1:1 Prep — ${brief.stakeholder.title}`);
  if (roleTeam) {
    lines.push(`_${roleTeam}_`);
  }
  lines.push("");

  lines.push(`## Open Tasks (${brief.assignedTasks.length})`);
  if (brief.assignedTasks.length === 0) {
    lines.push("- No open tasks assigned.");
  } else {
    for (const t of brief.assignedTasks) {
      const meta: string[] = [];
      if (t.priority) meta.push(t.priority.toUpperCase());
      if (t.due_date) meta.push(`due ${t.due_date}`);
      if (t.project_title) meta.push(t.project_title);
      const suffix = meta.length > 0 ? ` _(${meta.join(" · ")})_` : "";
      lines.push(`- [ ] ${t.title}${suffix}`);
    }
  }
  lines.push("");

  lines.push(`## Pending Decisions (${brief.pendingDecisions.length})`);
  if (brief.pendingDecisions.length === 0) {
    lines.push("- No pending decisions.");
  } else {
    for (const d of brief.pendingDecisions) {
      lines.push(`- **${d.title}** (${d.status || "proposed"})`);
    }
  }
  lines.push("");

  const meetingsWithIssues = brief.recentMeetings.filter(
    (m) => m.blockers.length > 0 || m.risks.length > 0
  );
  lines.push(`## Recent Meeting Blockers & Risks (${meetingsWithIssues.length})`);
  if (meetingsWithIssues.length === 0) {
    lines.push("- No active blockers or risks from recent meetings.");
  } else {
    for (const m of meetingsWithIssues) {
      const dateStr = m.meeting.meta.date ? ` (${m.meeting.meta.date})` : "";
      lines.push(`- **${m.meeting.title}**${dateStr}`);
      for (const b of m.blockers) {
        lines.push(`  - Blocker: ${b}`);
      }
      for (const r of m.risks) {
        lines.push(
          `  - Risk: ${r.risk}${r.impact ? ` (Impact: ${r.impact})` : ""}`
        );
      }
    }
  }
  lines.push("");

  lines.push(`## Recent Mentions (${brief.recentMentions.length})`);
  if (brief.recentMentions.length === 0) {
    lines.push("- No recent backlinks.");
  } else {
    for (const link of brief.recentMentions.slice(0, 6)) {
      const title = link.source_title || link.source_id;
      const snippet = link.context_snippet ? `: ${link.context_snippet}` : "";
      lines.push(`- **${title}**${snippet}`);
    }
  }

  return lines.join("\n");
}
