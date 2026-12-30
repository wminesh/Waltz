import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  applyProjectMovementTracking,
  sortProjectUpdates,
} from "./project-updates";
import {
  closeDb,
  createEntity,
  getBacklinks,
  getEntity,
  searchEntities,
  updateEntity,
} from "./db";

describe("Project Updates & Movements", () => {
  it("logs automatic movements and coalesces rapid consecutive changes", () => {
    const t0 = "2026-12-30T10:00:00.000Z";
    const t1 = "2026-12-30T10:00:30.000Z";
    const t2 = "2026-12-30T10:05:00.000Z";

    const base = {
      type: "project" as const,
      status: "planned",
      horizon: "next" as const,
      quarter: "2026-Q4",
      meta: { owner: "Alice" },
    };

    // Change 1: status planned -> in_progress
    const u1 = applyProjectMovementTracking(
      base,
      { ...base, status: "in_progress" },
      t0
    );
    assert.equal(u1?.length, 1);
    assert.equal(u1?.[0].kind, "movement");
    assert.deepEqual(u1?.[0].changes, [
      { field: "status", from: "planned", to: "in_progress" },
    ]);

    // Change 2 within 2 minutes: quarter 2026-Q4 -> 2027-Q1 (should coalesce)
    const u2 = applyProjectMovementTracking(
      { ...base, status: "in_progress", meta: { ...base.meta, updates: u1 } },
      {
        ...base,
        status: "in_progress",
        quarter: "2027-Q1",
        meta: { ...base.meta, updates: u1 },
      },
      t1
    );
    assert.equal(u2?.length, 1);
    assert.equal(u2?.[0].changes?.length, 2);

    // Change 3 after 5 minutes: horizon next -> now (should create a new entry)
    const u3 = applyProjectMovementTracking(
      {
        ...base,
        status: "in_progress",
        quarter: "2027-Q1",
        meta: { ...base.meta, updates: u2 },
      },
      {
        ...base,
        status: "in_progress",
        quarter: "2027-Q1",
        horizon: "now",
        meta: { ...base.meta, updates: u2 },
      },
      t2
    );
    assert.equal(u3?.length, 2);
    const sorted = sortProjectUpdates(u3);
    assert.equal(sorted[0].changes?.[0].field, "horizon");
  });

  it("removes a coalesced movement if reverted back to original values within window", () => {
    const t0 = "2026-12-30T10:00:00.000Z";
    const t1 = "2026-12-30T10:00:20.000Z";

    const base = {
      type: "project" as const,
      status: "planned",
      horizon: "now" as const,
      quarter: "2026-Q4",
      meta: {},
    };

    const u1 = applyProjectMovementTracking(
      base,
      { ...base, status: "blocked" },
      t0
    );
    assert.equal(u1?.length, 1);

    const u2 = applyProjectMovementTracking(
      { ...base, status: "blocked", meta: { updates: u1 } },
      { ...base, status: "planned", meta: { updates: u1 } },
      t1
    );
    assert.equal(u2, undefined);
  });

  describe("SQLite persistence, backlinks, and FTS search", () => {
    let tmpDir: string;
    const prevDbPath = process.env.WALTZ_DB_PATH;
    const prevSkipSeed = process.env.WALTZ_SKIP_SEED;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "waltz-updates-"));
      process.env.WALTZ_DB_PATH = path.join(tmpDir, "test.db");
      process.env.WALTZ_SKIP_SEED = "1";
      closeDb();
    });

    afterEach(() => {
      closeDb();
      if (prevDbPath === undefined) delete process.env.WALTZ_DB_PATH;
      else process.env.WALTZ_DB_PATH = prevDbPath;
      if (prevSkipSeed === undefined) delete process.env.WALTZ_SKIP_SEED;
      else process.env.WALTZ_SKIP_SEED = prevSkipSeed;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("logs movements via updateEntity and indexes manual update [[wikilinks]] into backlinks & search", () => {
      const stakeholder = createEntity({
        type: "stakeholder",
        title: "Elena Vance",
      });
      const relatedDecision = createEntity({
        type: "decision",
        title: "Telemetry Rollout Plan",
        status: "accepted",
      });
      const project = createEntity({
        type: "project",
        title: "Apollo Migration",
        status: "planned",
        horizon: "next",
        quarter: "2026-Q4",
      });

      const moved = updateEntity(project.id, { status: "in_progress" });
      assert.equal(moved?.meta.updates?.length, 1);
      assert.equal(moved?.meta.updates?.[0].kind, "movement");

      const withNote = updateEntity(project.id, {
        meta: {
          updates: [
            {
              id: "upd-manual-1",
              kind: "update",
              date: "2026-12-30",
              created_at: "2026-12-30T10:10:00.000Z",
              tag: "milestone",
              body: "Aligned cutover plan with [[Elena Vance]] for [[Telemetry Rollout Plan]].",
            },
            ...(moved?.meta.updates || []),
          ],
        },
      });

      const fetched = getEntity(project.id);
      assert.equal(fetched?.meta.updates?.length, 2);
      assert.equal(withNote?.meta.updates?.[0].tag, "milestone");

      const decisionBacklinks = getBacklinks(relatedDecision.id);
      assert.ok(
        decisionBacklinks.some((b) => b.source_id === project.id),
        "Expected [[Telemetry Rollout Plan]] in project update to create a backlink"
      );

      const stakeholderBacklinks = getBacklinks(stakeholder.id);
      assert.equal(
        stakeholderBacklinks.some((b) => b.source_id === project.id),
        false,
        "Expected [[Elena Vance]] in project update body not to link stakeholder"
      );

      const searchResults = searchEntities("cutover");
      assert.ok(
        searchResults.some((r) => r.id === project.id),
        "Expected update body text to be indexed in FTS search"
      );
    });
  });
});
