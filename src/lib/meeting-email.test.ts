import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMailtoUrl,
  buildMeetingUpdateBrief,
  extractEmailFromTeamsInput,
} from "./meeting-email";
import { buildStakeholderContextualEmail } from "./stakeholder-prep";
import type { Entity, StakeholderPrepBrief, TaskItem } from "./types";

describe("Meeting email brief helpers", () => {
  it("extracts email from plain email or Teams URL", () => {
    assert.equal(
      extractEmailFromTeamsInput("sarah@acme.internal"),
      "sarah@acme.internal"
    );
    assert.equal(
      extractEmailFromTeamsInput(
        "https://teams.microsoft.com/l/chat/0/0?users=marcus@acme.internal"
      ),
      "marcus@acme.internal"
    );
    assert.equal(
      extractEmailFromTeamsInput("https://teams.microsoft.com/l/channel/123"),
      null
    );
  });

  it("formats key outcomes, action items, and dependencies in brief", () => {
    const meeting: Entity = {
      id: "mtg-1",
      type: "meeting",
      title: "Q2 Launch Readiness",
      body: "",
      status: "",
      horizon: "",
      quarter: "",
      meta: {
        date: "2026-12-23",
        keyOutcomes: ["Approved phased rollout starting Jan 5"],
        dependencies: [
          { dependency: "WorkOS SCIM approval", affects: "Enterprise Beta" },
        ],
      },
      is_sample: 0,
      created_at: "2026-12-23T10:00:00Z",
      updated_at: "2026-12-23T10:00:00Z",
    };
    const tasks: TaskItem[] = [
      {
        id: "t-1",
        title: "Finalize security checklist",
        done: false,
        source_entity_id: "mtg-1",
        source_line_index: null,
        project_id: null,
        assignee: "Marcus Rivera",
        due_date: "2026-12-28",
        priority: "high",
        is_sample: 0,
        created_at: "2026-12-23T10:00:00Z",
        updated_at: "2026-12-23T10:00:00Z",
      },
    ];

    const { subject, body } = buildMeetingUpdateBrief({ meeting, tasks });
    assert.equal(subject, "Meeting Update: Q2 Launch Readiness (2026-12-23)");
    assert.ok(body.includes("KEY OUTCOMES"));
    assert.ok(body.includes("Approved phased rollout starting Jan 5"));
    assert.ok(body.includes("ACTION ITEMS"));
    assert.ok(body.includes("Finalize security checklist (Owner: Marcus Rivera, Due: 2026-12-28)"));
    assert.ok(body.includes("DEPENDENCIES"));
    assert.ok(body.includes("WorkOS SCIM approval (Affects: Enterprise Beta)"));

    const mailto = buildMailtoUrl({
      to: ["sarah@acme.internal", "marcus@acme.internal"],
      cc: ["priya@acme.internal"],
      subject,
      body,
    });
    assert.ok(mailto.startsWith("mailto:sarah@acme.internal,marcus@acme.internal?"));
    assert.ok(mailto.includes("cc=priya%40acme.internal"));
    assert.ok(!mailto.includes("+"));
  });

  it("builds a contextual stakeholder email from prep brief", () => {
    const prepBrief: StakeholderPrepBrief = {
      stakeholder: {
        id: "stk-1",
        type: "stakeholder",
        title: "Sarah Chen",
        body: "",
        status: "active",
        horizon: "",
        quarter: "",
        meta: { teamsLink: "sarah@acme.internal" },
        is_sample: 0,
        created_at: "2026-12-23T10:00:00Z",
        updated_at: "2026-12-23T10:00:00Z",
      },
      assignedTasks: [
        {
          id: "t-1",
          title: "Approve Q2 budget",
          done: false,
          source_entity_id: null,
          source_line_index: null,
          project_id: "p-1",
          project_title: "Enterprise SSO",
          assignee: "Sarah Chen",
          due_date: "2026-12-30",
          priority: "high",
          is_sample: 0,
          created_at: "2026-12-23T10:00:00Z",
          updated_at: "2026-12-23T10:00:00Z",
        },
      ],
      pendingDecisions: [
        {
          id: "d-1",
          type: "decision",
          title: "Adopt WorkOS",
          body: "",
          status: "proposed",
          horizon: "",
          quarter: "",
          meta: {},
          is_sample: 0,
          created_at: "2026-12-23T10:00:00Z",
          updated_at: "2026-12-23T10:00:00Z",
        },
      ],
      recentMeetings: [],
      recentMentions: [],
    };

    const email = buildStakeholderContextualEmail(prepBrief);
    assert.deepEqual(email.to, ["sarah@acme.internal"]);
    assert.equal(email.subject, "Sync & Follow-ups — Sarah Chen");
    assert.ok(email.body.includes("Hi Sarah,"));
    assert.ok(email.body.includes("Approve Q2 budget (Enterprise SSO, Due: 2026-12-30)"));
    assert.ok(email.body.includes("Adopt WorkOS (proposed)"));
  });
});
