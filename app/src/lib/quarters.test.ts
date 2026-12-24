import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildRoadmapQuarters,
  getRollingQuarters,
  normalizeQuarter,
} from "./quarters";
import type { Entity } from "./types";

describe("Roadmap Quarters Utilities", () => {
  it("normalizes YYYY-QN and QN YYYY formats", () => {
    assert.equal(normalizeQuarter("2026-Q4"), "Q4 2026");
    assert.equal(normalizeQuarter("Q1 2027"), "Q1 2027");
    assert.equal(normalizeQuarter("q2-2027"), "Q2 2027");
    assert.equal(normalizeQuarter(""), "unscheduled");
    assert.equal(normalizeQuarter("unscheduled"), "unscheduled");
  });

  it("generates rolling 4 quarters from a given date", () => {
    const q = getRollingQuarters(new Date("2026-12-23T00:00:00Z"), 4);
    assert.deepEqual(q, ["Q4 2026", "Q1 2027", "Q2 2027", "Q3 2027"]);
  });

  it("merges rolling quarters with existing project quarters in chronological order", () => {
    const projects = [
      { id: "1", quarter: "2026-Q4" },
      { id: "2", quarter: "Q4 2027" },
      { id: "3", quarter: "" },
    ] as Entity[];

    const cols = buildRoadmapQuarters(
      projects,
      new Date("2026-12-23T00:00:00Z")
    );
    assert.deepEqual(cols, [
      "Q4 2026",
      "Q1 2027",
      "Q2 2027",
      "Q3 2027",
      "Q4 2027",
      "unscheduled",
    ]);
  });
});
