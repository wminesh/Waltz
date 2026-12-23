import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeFlexibleJsonPayload,
  tryParseFlexibleJson,
} from "./json-normalizer";

describe("Flexible JSON normalizer", () => {
  it("normalizes grouped JSON without IDs into entities and tasks", () => {
    const res = normalizeFlexibleJsonPayload({
      stakeholders: [
        {
          name: "Elena Rostova",
          role: "VP Engineering",
          team: "Core Platform",
          email: "elena@company.com",
        },
      ],
      projects: [
        {
          title: "Zero-Downtime Migrations",
          horizon: "now",
          status: "in_progress",
          summary: "Online schema migration pipeline",
        },
      ],
      tasks: [
        {
          title: "Review migration runbook",
          owner: "Elena Rostova",
          dueDate: "2026-12-30",
          priority: "high",
        },
      ],
    });

    assert.equal(res.entities.length, 2);
    assert.equal(res.entities[0].type, "stakeholder");
    assert.equal(res.entities[0].title, "Elena Rostova");
    assert.equal(res.entities[0].meta.role, "VP Engineering");
    assert.equal(res.entities[0].meta.teamsLink, "elena@company.com");

    assert.equal(res.entities[1].type, "project");
    assert.equal(res.entities[1].horizon, "now");
    assert.equal(res.entities[1].meta.summary, "Online schema migration pipeline");

    assert.equal(res.tasks?.length, 1);
    assert.equal(res.tasks?.[0].assignee, "Elena Rostova");
    assert.equal(res.tasks?.[0].due_date, "2026-12-30");
    assert.equal(res.tasks?.[0].priority, "high");
  });

  it("normalizes flat array JSON and returns null for plain text", () => {
    const parsed = tryParseFlexibleJson(
      JSON.stringify([
        { type: "stakeholder", name: "Alex Kim", team: "Design" },
        { type: "decision", title: "Use Postgres RLS", status: "accepted" },
      ])
    );
    assert.ok(parsed);
    assert.equal(parsed.entities.length, 2);
    assert.equal(parsed.entities[0].type, "stakeholder");
    assert.equal(parsed.entities[1].type, "decision");

    assert.equal(tryParseFlexibleJson("Just a regular inbox note"), null);
  });
});
