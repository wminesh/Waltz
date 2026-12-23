import { cleanTaskTitle } from "./parser";
import {
  extractEmailFromTeamsInput,
  stripMarkdownForPlainText,
} from "./meeting-email";
import { resolveStakeholderTeamsInput } from "./teams";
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

/**
 * Builds a concise, contextual email draft for a stakeholder from their
 * open tasks, pending decisions, and recent meeting blockers/risks.
 */
export function buildStakeholderContextualEmail(brief: StakeholderPrepBrief): {
  to: string[];
  subject: string;
  body: string;
} {
  const email = extractEmailFromTeamsInput(
    resolveStakeholderTeamsInput(brief.stakeholder)
  );
  const firstName = brief.stakeholder.title.trim().split(/\s+/)[0] || "there";
  const subject = `Sync & Follow-ups — ${brief.stakeholder.title}`;

  const sections: string[] = [];
  sections.push(`Hi ${firstName},\n\nSharing a quick summary of open items and topics for us to align on:`);

  if (brief.assignedTasks.length > 0) {
    const taskLines = brief.assignedTasks.map((t) => {
      const title = stripMarkdownForPlainText(cleanTaskTitle(t.title));
      const meta: string[] = [];
      if (t.project_title) meta.push(t.project_title);
      if (t.due_date) meta.push(`Due: ${t.due_date}`);
      const suffix = meta.length > 0 ? ` (${meta.join(", ")})` : "";
      return `- ${title}${suffix}`;
    });
    sections.push("OPEN ACTION ITEMS\n" + taskLines.join("\n"));
  }

  if (brief.pendingDecisions.length > 0) {
    sections.push(
      "PENDING DECISIONS\n" +
        brief.pendingDecisions
          .map(
            (d) =>
              `- ${stripMarkdownForPlainText(d.title)} (${d.status || "proposed"})`
          )
          .join("\n")
    );
  }

  const issueLines: string[] = [];
  for (const m of brief.recentMeetings) {
    for (const b of m.blockers) {
      issueLines.push(
        `- [${m.meeting.title}] Blocker: ${stripMarkdownForPlainText(b)}`
      );
    }
    for (const r of m.risks) {
      issueLines.push(
        `- [${m.meeting.title}] Risk: ${stripMarkdownForPlainText(r.risk)}${r.impact ? ` (Impact: ${stripMarkdownForPlainText(r.impact)})` : ""}`
      );
    }
  }
  if (issueLines.length > 0) {
    sections.push("BLOCKERS & RISKS\n" + issueLines.join("\n"));
  }

  sections.push("Best,");

  return {
    to: email ? [email] : [],
    subject,
    body: sections.join("\n\n"),
  };
}
