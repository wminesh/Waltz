import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatMeetingContext, formatProjectContext } from "./context-export";
import type { Entity, TaskItem } from "./types";

const baseProject: Entity = {
  id: "proj-1",
  type: "project",
  title: "Q1 Billing Overhaul",
  body: "Detailed rollout plan for tiered billing.",
  status: "in_progress",
  horizon: "now",
  quarter: "Q1 2027",
  meta: {
    summary: "Modernize invoicing and retry logic.",
  },
  is_sample: 0,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-24T00:00:00Z",
};

const sampleTasks: TaskItem[] = [
  {
    id: "t-1",
    title: "Finalize Stripe webhook handler",
    done: false,
    source_entity_id: "proj-1",
    source_line_index: null,
    project_id: "proj-1",
    assignee: "Alice Kim",
    due_date: "2026-12-30",
    priority: "high",
    is_sample: 0,
    created_at: "2026-12-20T00:00:00Z",
    updated_at: "2026-12-20T00:00:00Z",
  },
  {
    id: "t-2",
    title: "Audit legacy invoice schema",
    done: true,
    source_entity_id: "proj-1",
    source_line_index: null,
    project_id: "proj-1",
    assignee: "Bob Lee",
    due_date: "",
    priority: "medium",
    is_sample: 0,
    created_at: "2026-12-18T00:00:00Z",
    updated_at: "2026-12-19T00:00:00Z",
  },
];

const sampleDecision: Entity = {
  id: "dec-1",
  type: "decision",
  title: "D-001: Use idempotent invoice keys",
  body: "",
  status: "accepted",
  horizon: "",
  quarter: "",
  meta: {
    projectId: "proj-1",
    decision: "All invoice creation calls must pass an idempotency key.",
  },
  is_sample: 0,
  created_at: "2026-12-21T00:00:00Z",
  updated_at: "2026-12-21T00:00:00Z",
};

const sampleMeeting: Entity = {
  id: "mtg-1",
  type: "meeting",
  title: "Billing Architecture Sync",
  body: "Discussed retry backoff windows.",
  status: "",
  horizon: "",
  quarter: "",
  meta: {
    date: "2026-12-23",
    duration: "45m",
    projectId: "proj-1",
    attendees: ["Alice Kim", "Bob Lee"],
    summary: "Aligned on Stripe webhook retries and idempotency.",
    keyOutcomes: ["Agreed on exponential backoff"],
    blockers: ["Waiting on finance sandbox credentials"],
    risks: [{ risk: "Webhook timeout", impact: "High" }],
    dependencies: [{ dependency: "Finance API", affects: "Invoice sync" }],
    workingAgreements: [{ id: "WA-1", agreement: "No breaking schema changes", notes: "Zero downtime" }],
    optionsDiscussed: [{ option: "Sync vs Async", pros: "Resilient", cons: "Eventual consistency", constraints: "30s SLA" }],
  },
  is_sample: 0,
  created_at: "2026-12-23T00:00:00Z",
  updated_at: "2026-12-23T00:00:00Z",
};

describe("context-export formatters", () => {
  it("formats full and concise project context", () => {
    const full = formatProjectContext(
      {
        project: baseProject,
        tasks: sampleTasks,
        decisions: [sampleDecision],
        meetings: [sampleMeeting],
      },
      "full"
    );
    assert.ok(full.includes("# Project: Q1 Billing Overhaul"));
    assert.ok(full.includes("## Overview & Notes"));
    assert.ok(full.includes("Detailed rollout plan for tiered billing."));
    assert.ok(full.includes("## Tasks (1 open, 1 done)"));
    assert.ok(full.includes("- [ ] Finalize Stripe webhook handler"));
    assert.ok(full.includes("- [x] Audit legacy invoice schema"));
    assert.ok(full.includes("## Linked Meetings"));
    assert.ok(full.includes("**Billing Architecture Sync** (2026-12-23)"));

    const concise = formatProjectContext(
      {
        project: baseProject,
        tasks: sampleTasks,
        decisions: [sampleDecision],
        meetings: [sampleMeeting],
      },
      "concise"
    );
    assert.ok(concise.includes("## Summary"));
    assert.ok(concise.includes("## Open Tasks (1)"));
    assert.ok(!concise.includes("Audit legacy invoice schema"));
    assert.ok(!concise.includes("## Linked Meetings"));
    assert.ok(!concise.includes("## Overview & Notes"));
  });

  it("formats full and concise meeting context", () => {
    const full = formatMeetingContext(
      {
        meeting: sampleMeeting,
        project: baseProject,
        tasks: sampleTasks,
        decisions: [sampleDecision],
      },
      "full"
    );
    assert.ok(full.includes("# Meeting: Billing Architecture Sync"));
    assert.ok(full.includes("Project: Q1 Billing Overhaul"));
    assert.ok(full.includes("## Key Outcomes"));
    assert.ok(full.includes("## Blockers"));
    assert.ok(full.includes("## Action Items (1 open, 1 done)"));
    assert.ok(full.includes("## Risks"));
    assert.ok(full.includes("## Dependencies"));
    assert.ok(full.includes("## Working Agreements"));
    assert.ok(full.includes("## Options Discussed"));
    assert.ok(full.includes("## Notes"));

    const concise = formatMeetingContext(
      {
        meeting: sampleMeeting,
        project: baseProject,
        tasks: sampleTasks,
        decisions: [sampleDecision],
      },
      "concise"
    );
    assert.ok(concise.includes("## Summary"));
    assert.ok(concise.includes("## Key Outcomes"));
    assert.ok(concise.includes("## Blockers"));
    assert.ok(concise.includes("## Open Action Items (1)"));
    assert.ok(concise.includes("## Decisions"));
    assert.ok(!concise.includes("## Risks"));
    assert.ok(!concise.includes("## Notes"));
  });
});
