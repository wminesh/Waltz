import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "waltz-test-"));
process.env.WALTZ_DB_PATH = path.join(tmpDir, "test.db");
process.env.WALTZ_SKIP_SEED = "0";

import {
  clearSampleData,
  createEntity,
  exportAllJson,
  getBacklinks,
  getEntity,
  getEntityBriefing,
  getGraphData,
  getRelatedContext,
  hasSampleData,
  importAllJson,
  listEntities,
  listTasks,
  searchEntities,
  updateEntity,
  updateTask,
} from "./db";
import { cleanTaskTitle, extractCheckboxTasks } from "./parser";

describe("Waltz SQLite Data Layer", () => {
  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("seeds sample data on first access and indexes backlinks + tasks", () => {
    const entities = listEntities();
    assert.ok(entities.length >= 10, "Should seed sample entities");
    assert.equal(hasSampleData(), true);

    const sarahBacklinks = getBacklinks("stk-sarah");
    assert.ok(sarahBacklinks.length >= 3, "Sarah should have backlinks");

    const tasks = listTasks();
    assert.ok(tasks.length >= 4, "Markdown checkboxes should sync into tasks");
  });

  it("supports FTS5 full-text search across entities and tags", () => {
    const results = searchEntities("WorkOS");
    assert.ok(results.some((r) => r.id === "dec-workos"));

    const tagResults = searchEntities("", { tag: "enterprise" });
    assert.ok(tagResults.length >= 2);
  });

  it("syncs checkbox toggle bidirectionally between tasks and meeting markdown", () => {
    const meeting = createEntity({
      type: "meeting",
      title: "Test Sync Meeting",
      body: "Notes\n- [ ] Send spec to [[Sarah Chen]]\n- [x] Book room",
    });

    const tasks = listTasks().filter((t) => t.source_entity_id === meeting.id);
    assert.equal(tasks.length, 2);
    const openTask = tasks.find((t) => !t.done)!;
    assert.equal(openTask.title, "Send spec to Sarah Chen");

    // Toggle done in tasks tracker
    const updated = updateTask(openTask.id, { done: true });
    assert.equal(updated?.done, true);

    // Verify markdown body in meeting was updated
    const refreshedMeeting = getEntity(meeting.id)!;
    assert.ok(refreshedMeeting.body.includes("- [x] Send spec to [[Sarah Chen]]"));

    // Update markdown back to unchecked
    updateEntity(meeting.id, {
      body: "Notes\n- [ ] Send spec to [[Sarah Chen]]\n- [x] Book room",
    });
    const refreshedTasks = listTasks().filter(
      (t) => t.source_entity_id === meeting.id
    );
    assert.equal(
      refreshedTasks.find((t) => t.title.includes("Send spec"))?.done,
      false
    );
  });

  it("exports full workspace data as JSON", () => {
    const exported = exportAllJson();
    assert.equal(exported.version, 1);
    assert.ok(exported.exported_at);
    assert.equal(exported.counts.entities, exported.entities.length);
    assert.equal(exported.counts.tasks, exported.tasks.length);
    assert.equal(exported.counts.links, exported.links.length);
    assert.equal(exported.counts.tags, exported.tags.length);
    assert.ok(exported.entities.length > 0);
  });

  it("round-trips full workspace data via exportAllJson and importAllJson", () => {
    const snapshot = exportAllJson();
    const extra = createEntity({
      type: "note",
      title: "Temporary Note Before Restore",
      body: "Should be removed on replace",
    });
    assert.ok(getEntity(extra.id));

    // Replace restores exact snapshot
    const replaceRes = importAllJson(snapshot, { mode: "replace" });
    assert.equal(replaceRes.mode, "replace");
    assert.equal(replaceRes.entitiesImported, snapshot.entities.length);
    assert.equal(replaceRes.tasksImported, snapshot.tasks.length);
    assert.equal(getEntity(extra.id), null);

    // Merge adds new items without removing existing ones
    const mergeRes = importAllJson(
      {
        entities: [
          {
            id: "note-imported-1",
            type: "note",
            title: "Imported Note",
            body: "Restored from backup #backup",
            status: "",
            horizon: "",
            quarter: "",
            meta: {},
            is_sample: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
        tasks: [],
      },
      { mode: "merge" }
    );
    assert.equal(mergeRes.mode, "merge");
    assert.equal(mergeRes.entitiesImported, 1);
    assert.ok(getEntity("note-imported-1"));
    assert.ok(listEntities().length >= snapshot.entities.length + 1);
  });

  it("builds typed graph nodes and edges and clears sample data cleanly", () => {
    const graph = getGraphData();
    assert.ok(graph.nodes.length > 0);
    assert.ok(graph.edges.length > 0);
    assert.ok(
      graph.nodes.every(
        (n) =>
          typeof n.openTaskCount === "number" &&
          typeof n.updated_at === "string"
      )
    );
    assert.ok(
      graph.edges.every(
        (e) => typeof e.kind === "string" && typeof e.snippet === "string"
      )
    );
    assert.ok(
      graph.edges.some((e) => e.kind === "decided" || e.kind === "shapes" || e.kind === "attended"),
      "Should infer semantic edge kinds from entity types"
    );

    const res = clearSampleData();
    assert.ok(res.deletedEntities > 0);
    assert.equal(hasSampleData(), false);
  });

  it("computes 2-hop related context excluding direct neighbors", () => {
    const a = createEntity({ type: "note", title: "Alpha Hub", body: "" });
    const b = createEntity({ type: "note", title: "Bridge Mid", body: "Links [[Alpha Hub]]" });
    const c = createEntity({ type: "note", title: "Two Hop Target", body: "Links [[Bridge Mid]]" });

    const related = getRelatedContext(a.id);
    const hit = related.find((r) => r.id === c.id);
    assert.ok(hit, "Should surface 2-hop neighbor");
    assert.ok(hit.reasons.some((r) => r.includes("Bridge Mid")));
    assert.ok(!related.some((r) => r.id === b.id), "Should exclude direct 1-hop neighbor");
  });

  it("generates a 1-2 hop briefing with markdown for stakeholders and meetings", () => {
    const project = createEntity({
      type: "project",
      title: "Briefing Project",
      status: "in_progress",
      horizon: "now",
      body: "",
    });
    const person = createEntity({
      type: "stakeholder",
      title: "Jordan Lee",
      body: "",
    });
    const meeting = createEntity({
      type: "meeting",
      title: "Weekly Sync",
      body: "Met with [[Jordan Lee]] about [[Briefing Project]]\n- [ ] Follow up with Jordan",
      meta: { date: "2026-12-20" },
    });

    const briefing = getEntityBriefing(person.id);
    assert.ok(briefing, "Should build briefing for stakeholder");
    assert.ok(briefing.projects.some((p) => p.id === project.id));
    assert.ok(briefing.recentMeetings.some((m) => m.id === meeting.id));
    assert.ok(briefing.openTasks.some((t) => t.title.includes("Follow up")));
    assert.ok(briefing.markdown.includes("# Briefing: Jordan Lee"));
  });

  it("cleans markdown formatting and imported metadata from task titles", () => {
    assert.equal(
      cleanTaskTitle(
        "ACT-1: Follow up with [[Alex Chen]] — *Owner:* [[Alex Chen]] *(Due: 2026-12-30 · Status: Open)*"
      ),
      "ACT-1: Follow up with Alex Chen"
    );
    assert.equal(
      cleanTaskTitle(
        "**Review** [[Project Alpha|Alpha]] [API spec](https://example.com/spec) for `v2` *launch*"
      ),
      "Review Alpha API spec for v2 launch"
    );

    const parsed = extractCheckboxTasks(
      "- [ ] **Confirm** [[Sarah Chen]] on `SSO` *(Due: 2026-12-31)*"
    );
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].title, "Confirm Sarah Chen on SSO");
    assert.equal(parsed[0].firstMention, "Sarah Chen");
  });
});
