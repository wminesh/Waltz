import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "waltz-import-test-"));
process.env.WALTZ_DB_PATH = path.join(tmpDir, "test.db");
process.env.WALTZ_SKIP_SEED = "1";

import {
  getBacklinks,
  getEntity,
  listEntities,
  listTasks,
  updateTask,
} from "./db";
import { parseMeetingReport } from "./meeting-report-parser";
import { buildImportPreview, commitMeetingImport } from "./meeting-import";

const MARKDOWN_SAMPLE = `Executive Meeting Report
Q1 Platform Sync

## 1. Meeting Information
| Details | Value |
| --- | --- |
| Topic / Meeting Name | Q1 Platform Sync |
| Date & Time (ET) | 2026-12-20 |
| Duration | 30 minutes |
| Participants | Alice Kim, Bob Patel |

## 2. Action Item Summary
| ID | Action Item | Owner | Due Date | Status | Blocker / Dependency | Linked Decision(s) |
| --- | --- | --- | --- | --- | --- | --- |
| A-001 | Ship auth middleware | Alice Kim | 2026-12-28 | In progress | None | D-001 |
| A-002 | Audit SQLite indexes | Bob Patel | Not stated | Done | None | D-001 |

## 3. Meeting Summary
### Executive summary
Aligned on Q1 auth and SQLite indexing rollout.
### Key outcomes
- Auth middleware is ready for staging.
### Primary blocker
- Staging secrets pending.

## 4. Decisions
| ID | Decision | Dependencies / Risks | Status |
| --- | --- | --- | --- |
| D-001 | Adopt passkey authentication for enterprise tier. | Browser support | Agreed |
| D-002 | Evaluate read replicas in Q2. | Cost | Proposed |
`;

describe("ChatGPT Meeting Report Parser & Importer", () => {
  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("parses the Reference RTF Executive Meeting Report text accurately", () => {
    const rtfPath = path.resolve(
      process.cwd(),
      path.basename(process.cwd()) === "app" ? ".." : ".",
      "References",
      "Executive Meeting Report Format.rtf"
    );
    const extractedText = execFileSync(
      "textutil",
      ["-convert", "txt", "-stdout", rtfPath],
      { encoding: "utf8" }
    );

    const parsed = parseMeetingReport(extractedText);
    assert.equal(parsed.title, "Imagine Word extraction");
    assert.equal(parsed.subtitle, "imAgIne – Word Document Copy Extraction");
    assert.equal(parsed.date, "");
    assert.equal(parsed.duration, "Approximately 27 minutes");
    assert.deepEqual(parsed.participants, [
      "Minesh Wadhwa",
      "Abhijit Sengupta",
      "Vijaya Vallem",
      "Cameron Sherrill",
    ]);

    assert.equal(parsed.actionItems.length, 4);
    assert.equal(parsed.actionItems[0].id, "A-001");
    assert.equal(parsed.actionItems[0].owner, "Cameron Sherrill");
    assert.equal(parsed.actionItems[0].done, false);
    assert.deepEqual(parsed.actionItems[0].linkedDecisions, ["D-003"]);

    assert.equal(parsed.decisions.length, 6);
    assert.equal(parsed.decisions[0].id, "D-001");
    assert.equal(parsed.decisions[0].mappedStatus, "accepted");
    assert.ok(parsed.decisions[0].evidence.includes("Vijaya, 07:32"));

    assert.equal(parsed.workingAgreements.length, 5);
    assert.equal(parsed.risks.length, 4);
    assert.equal(parsed.dependencies.length, 7);
    assert.ok(parsed.executiveSummary.length > 0);
    assert.ok(parsed.keyOutcomes.length > 0);
    assert.ok(parsed.primaryBlocker.length > 0);
  });

  it("parses Markdown pipe-table ChatGPT reports", () => {
    const parsed = parseMeetingReport(MARKDOWN_SAMPLE);
    assert.equal(parsed.title, "Q1 Platform Sync");
    assert.equal(parsed.date, "2026-12-20");
    assert.deepEqual(parsed.participants, ["Alice Kim", "Bob Patel"]);
    assert.equal(parsed.actionItems.length, 2);
    assert.equal(parsed.actionItems[0].dueDate, "2026-12-28");
    assert.equal(parsed.actionItems[0].done, false);
    assert.equal(parsed.actionItems[1].done, true);
    assert.equal(parsed.decisions.length, 2);
    assert.equal(parsed.decisions[0].mappedStatus, "accepted");
    assert.equal(parsed.decisions[1].mappedStatus, "proposed");
  });

  it("imports Meeting, Tasks, Decisions, and Stakeholders and upserts on re-import", () => {
    const preview1 = buildImportPreview(MARKDOWN_SAMPLE);
    assert.equal(preview1.existingMeeting, null);
    assert.equal(preview1.stakeholders.length, 2);
    assert.equal(preview1.stakeholders.every((s) => s.isNew), true);

    const commit1 = commitMeetingImport({
      text: MARKDOWN_SAMPLE,
      createStakeholders: ["Alice Kim", "Bob Patel"],
    });
    assert.equal(commit1.meetingUpdated, false);
    assert.equal(commit1.createdStakeholders, 2);
    assert.equal(commit1.decisionsCreated, 2);
    assert.equal(commit1.tasksSynced, 2);

    const stakeholders = listEntities({ type: "stakeholder" });
    assert.equal(stakeholders.length, 2);

    const decisions = listEntities({ type: "decision" });
    assert.equal(decisions.length, 2);
    assert.ok(decisions.some((d) => d.status === "accepted"));
    assert.ok(decisions.some((d) => d.status === "proposed"));

    const tasks = listTasks().filter(
      (t) => t.source_entity_id === commit1.meetingId
    );
    assert.equal(tasks.length, 2);
    const a1 = tasks.find((t) => t.title.startsWith("A-001:"))!;
    assert.equal(a1.assignee, "Alice Kim");
    assert.equal(a1.due_date, "2026-12-28");
    assert.equal(a1.done, false);

    // Two-way task sync check
    updateTask(a1.id, { done: true });
    const refreshedMeeting = getEntity(commit1.meetingId)!;
    assert.ok(refreshedMeeting.body.includes("- [x] A-001:"));

    // Backlinks from meeting to stakeholders & decisions
    const alice = stakeholders.find((s) => s.title === "Alice Kim")!;
    const aliceLinks = getBacklinks(alice.id);
    assert.ok(aliceLinks.some((l) => l.source_id === commit1.meetingId));

    // Re-import updated report -> should match existing meeting & upsert without duplicates
    const updatedMarkdown = MARKDOWN_SAMPLE.replace(
      "| A-001 | Ship auth middleware | Alice Kim | 2026-12-28 | In progress | None | D-001 |",
      "| A-001 | Ship auth middleware | Alice Kim | 2026-12-28 | Done | None | D-001 |"
    ).replace(
      "| D-002 | Evaluate read replicas in Q2. | Cost | Proposed |",
      "| D-002 | Evaluate read replicas in Q2. | Cost | Agreed |"
    );

    const preview2 = buildImportPreview(updatedMarkdown);
    assert.equal(preview2.existingMeeting?.id, commit1.meetingId);
    assert.equal(preview2.stakeholders.every((s) => !s.isNew), true);

    const commit2 = commitMeetingImport({
      text: updatedMarkdown,
      updateMeetingId: commit1.meetingId,
      createStakeholders: [],
    });
    assert.equal(commit2.meetingUpdated, true);
    assert.equal(commit2.createdStakeholders, 0);
    assert.equal(commit2.decisionsCreated, 0);
    assert.equal(commit2.decisionsUpdated, 2);

    assert.equal(listEntities({ type: "meeting" }).length, 1);
    assert.equal(listEntities({ type: "stakeholder" }).length, 2);
    assert.equal(listEntities({ type: "decision" }).length, 2);
    const d2 = listEntities({ type: "decision" }).find(
      (d) => d.meta.externalId === "D-002"
    )!;
    assert.equal(d2.status, "accepted");
  });

  it("creates a new in_progress/now Project inline when newProjectTitle is provided", () => {
    const res = commitMeetingImport({
      text: MARKDOWN_SAMPLE.replace("Q1 Platform Sync", "Apollo Launch Sync"),
      newProjectTitle: "Apollo Launch",
    });

    assert.equal(res.projectCreated, true);
    assert.ok(res.projectId);

    const project = getEntity(res.projectId!)!;
    assert.equal(project.type, "project");
    assert.equal(project.title, "Apollo Launch");
    assert.equal(project.status, "in_progress");
    assert.equal(project.horizon, "now");

    const meeting = getEntity(res.meetingId)!;
    assert.equal(meeting.meta.projectId, project.id);

    const tasks = listTasks().filter((t) => t.source_entity_id === meeting.id);
    assert.ok(tasks.length > 0);
    assert.ok(tasks.every((t) => t.project_id === project.id));
  });

  it("parses plain-text ChatGPT web UI copy with unnumbered headings, tab tables, and colon subheadings", () => {
    const chatGptCopy = `Executive Meeting Report
Q2 API Reliability Review

Meeting Information
Topic: Q2 API Reliability Review
Date: 2026-12-22
Duration: 45 minutes
Participants: Elena Vance, Marcus Lee

Meeting Summary
Executive Summary: Reviewed p99 latency regressions and rollout plan.
Key Outcomes:
• Agreed to cap batch size at 50 items.
• Canary dashboard is live.
Primary Blockers:
• Waiting on Redis cluster quota increase.

Action Items
Action Item\tOwner\tDue Date\tStatus\tBlocker
Increase Redis pool size\tMarcus Lee\t2026-12-29\tIn progress\tWaiting on quota ticket
Publish latency runbook\tElena Vance\t2026-12-24\tDone\tNone

Decisions
- D-001: Cap batch size at 50 items for Q2.
- D-002: Move canary alerts to #oncall-api.
`;

    const parsed = parseMeetingReport(chatGptCopy);
    assert.equal(parsed.title, "Q2 API Reliability Review");
    assert.equal(parsed.date, "2026-12-22");
    assert.equal(parsed.duration, "45 minutes");
    assert.deepEqual(parsed.participants, ["Elena Vance", "Marcus Lee"]);
    assert.deepEqual(parsed.executiveSummary, [
      "Reviewed p99 latency regressions and rollout plan.",
    ]);
    assert.deepEqual(parsed.keyOutcomes, [
      "Agreed to cap batch size at 50 items.",
      "Canary dashboard is live.",
    ]);
    assert.deepEqual(parsed.primaryBlocker, [
      "Waiting on Redis cluster quota increase.",
    ]);
    assert.equal(parsed.actionItems.length, 2);
    assert.equal(parsed.actionItems[0].id, "A-001");
    assert.equal(parsed.actionItems[0].title, "Increase Redis pool size");
    assert.equal(parsed.actionItems[0].owner, "Marcus Lee");
    assert.equal(parsed.actionItems[0].blocker, "Waiting on quota ticket");
    assert.equal(parsed.actionItems[1].done, true);
    assert.equal(parsed.actionItems[1].blocker, "");
    assert.equal(parsed.decisions.length, 2);
    assert.equal(parsed.decisions[0].id, "D-001");
  });

  it("does not promote action-item-only owners into meeting stakeholders or decision stakeholders", () => {
    const md = `
## 1. Meeting Information
| Details | Value |
| --- | --- |
| Topic | Scope Check |
| Date | 2026-12-30 |
| Participants | Alice Kim |

## 2. Action Item Summary
| ID | Action Item | Owner | Due Date | Status | Blocker | Linked Decision(s) |
| --- | --- | --- | --- | --- | --- | --- |
| A-001 | Send follow-up deck | Charlie Brown | 2026-12-31 | Open | None | D-001 |

## 4. Decisions Made
| ID | Decision / Summary | Dependencies / Risks | Status |
| --- | --- | --- | --- |
| D-001 | Ship v1 without legacy export | None | Agreed |
`;

    const preview = buildImportPreview(md);
    assert.deepEqual(
      preview.stakeholders.map((s) => s.name),
      ["Alice Kim"],
      "Action-item-only owner Charlie Brown should not appear in preview.stakeholders"
    );

    const res = commitMeetingImport({
      text: md,
      newProjectTitle: "Scope Project",
      createStakeholders: ["Alice Kim"],
    });

    const stakeholders = listEntities({ type: "stakeholder" });
    assert.ok(stakeholders.some((s) => s.title === "Alice Kim"));
    assert.equal(
      stakeholders.some((s) => s.title === "Charlie Brown"),
      false,
      "Charlie Brown should not be created as a stakeholder"
    );

    const meeting = getEntity(res.meetingId)!;
    assert.deepEqual(meeting.meta.attendees, ["Alice Kim"]);
    assert.ok(
      !meeting.body.includes("[[Charlie Brown]]"),
      "Action item owner in meeting body should not be wrapped in [[...]]"
    );
    assert.ok(meeting.body.includes("— *Owner:* Charlie Brown"));

    const decisions = listEntities({ type: "decision" }).filter(
      (d) => d.meta.meetingId === res.meetingId
    );
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].meta.stakeholders, undefined);
  });
});
