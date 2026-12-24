import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  groupProjectsWithSlices,
  matchesProjectFilter,
  NO_PROJECT_FILTER,
} from "./project-filter";
import type { Entity } from "./types";

function makeProj(id: string, title: string, parentProjectId?: string): Entity {
  return {
    id,
    type: "project",
    title,
    body: "",
    status: "in_progress",
    horizon: "now",
    quarter: "Q1 2027",
    meta: parentProjectId ? { parentProjectId } : {},
    is_sample: 0,
    created_at: "2026-12-23T00:00:00Z",
    updated_at: "2026-12-23T00:00:00Z",
  };
}

describe("Project & thin-slice filter helpers", () => {
  const parent = makeProj("p-1", "Onboarding v2");
  const slice1 = makeProj("p-1a", "Slice B: Checklist", "p-1");
  const slice2 = makeProj("p-1b", "Slice A: Templates", "p-1");
  const other = makeProj("p-2", "Enterprise SSO");
  const projects = [slice1, parent, other, slice2];

  it("groups thin slices directly under their parent project in alphabetical order", () => {
    const grouped = groupProjectsWithSlices(projects);
    assert.deepEqual(
      grouped.map((g) => [g.project.id, g.isSlice]),
      [
        ["p-2", false],
        ["p-1", false],
        ["p-1b", true],
        ["p-1a", true],
      ]
    );
  });

  it("matches parent + slices for parent filter, exact slice for slice filter, and unlinked for No Project", () => {
    // All
    assert.equal(matchesProjectFilter(null, "", projects), true);
    assert.equal(matchesProjectFilter("p-1a", "", projects), true);

    // No Project
    assert.equal(matchesProjectFilter(null, NO_PROJECT_FILTER, projects), true);
    assert.equal(matchesProjectFilter("", NO_PROJECT_FILTER, projects), true);
    assert.equal(matchesProjectFilter("p-1", NO_PROJECT_FILTER, projects), false);

    // Parent rolls up its slices
    assert.equal(matchesProjectFilter("p-1", "p-1", projects), true);
    assert.equal(matchesProjectFilter("p-1a", "p-1", projects), true);
    assert.equal(matchesProjectFilter("p-1b", "p-1", projects), true);
    assert.equal(matchesProjectFilter("p-2", "p-1", projects), false);
    assert.equal(matchesProjectFilter(null, "p-1", projects), false);

    // Specific thin slice matches only that slice
    assert.equal(matchesProjectFilter("p-1a", "p-1a", projects), true);
    assert.equal(matchesProjectFilter("p-1b", "p-1a", projects), false);
    assert.equal(matchesProjectFilter("p-1", "p-1a", projects), false);
  });
});
