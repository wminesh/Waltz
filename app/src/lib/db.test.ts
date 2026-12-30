import { describe, it, after } from "node:test";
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
  createTask,
  deleteEntity,
  deleteTask,
  exportAllJson,
  getBacklinks,
  getDb,
  getEntity,
  getEntityBriefing,
  getGraphData,
  getRelatedContext,
  getStakeholderPrepBrief,
  hasSampleData,
  importAllJson,
  listEntities,
  listTasks,
  listTrashedEntities,
  mergeProjects,
  mergeStakeholders,
  previewJsonImport,
  purgeTrash,
  restoreEntity,
  searchEntities,
  searchTasks,
  updateEntity,
  updateTask,
} from "./db";
import { cleanTaskTitle, extractCheckboxTasks } from "./parser";
import { formatStakeholderPrepMarkdown } from "./stakeholder-prep";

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

  it("links project slices to parentProjectId in backlinks and graph", () => {
    const parent = createEntity({
      type: "project",
      title: "Parent Initiative",
      status: "in_progress",
      horizon: "now",
    });
    const slice = createEntity({
      type: "project",
      title: "Slice 1: MVP",
      status: "planned",
      horizon: "now",
      meta: { parentProjectId: parent.id },
    });

    const backlinks = getBacklinks(parent.id);
    assert.ok(backlinks.some((b) => b.source_id === slice.id));

    const graph = getGraphData({ types: ["project"] });
    assert.ok(
      graph.edges.some((e) => e.source === slice.id && e.target === parent.id)
    );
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
      body: "Discussed [[Briefing Project]]\n- [ ] Follow up with Jordan",
      meta: { date: "2026-12-20", attendees: ["Jordan Lee"] },
    });

    const briefing = getEntityBriefing(person.id);
    assert.ok(briefing, "Should build briefing for stakeholder");
    assert.ok(briefing.projects.some((p) => p.id === project.id));
    assert.ok(briefing.recentMeetings.some((m) => m.id === meeting.id));
    assert.ok(briefing.openTasks.some((t) => t.title.includes("Follow up")));
    assert.ok(briefing.markdown.includes("# Briefing: Jordan Lee"));
  });

  it("only links stakeholders from explicit metadata, not [[wiki-links]] in meeting or project notes", () => {
    const attendee = createEntity({
      type: "stakeholder",
      title: "Priya Nair",
    });
    const mentionedOnly = createEntity({
      type: "stakeholder",
      title: "Sam Rivera",
    });
    const refProject = createEntity({
      type: "project",
      title: "Alpha Launch",
      status: "in_progress",
      horizon: "now",
      meta: { owner: "Priya Nair" },
      body: "Additional notes mentioning [[Sam Rivera]].",
    });
    const meeting = createEntity({
      type: "meeting",
      title: "Launch Sync",
      body: "Discussed [[Alpha Launch]] and mentioned [[Sam Rivera]] in additional notes.",
      meta: {
        date: "2026-12-30",
        attendees: ["Priya Nair"],
      },
    });

    const attendeeBacklinks = getBacklinks(attendee.id);
    assert.ok(attendeeBacklinks.some((b) => b.source_id === meeting.id));
    assert.ok(attendeeBacklinks.some((b) => b.source_id === refProject.id));

    const mentionedBacklinks = getBacklinks(mentionedOnly.id);
    assert.equal(
      mentionedBacklinks.some((b) => b.source_id === meeting.id),
      false,
      "Meeting body [[Sam Rivera]] should not link stakeholder"
    );
    assert.equal(
      mentionedBacklinks.some((b) => b.source_id === refProject.id),
      false,
      "Project body [[Sam Rivera]] should not link stakeholder"
    );

    const projectBacklinks = getBacklinks(refProject.id);
    assert.ok(
      projectBacklinks.some((b) => b.source_id === meeting.id),
      "Non-stakeholder [[Alpha Launch]] wiki-link should still be indexed"
    );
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

  it("soft-deletes, restores, and permanently purges entities", () => {
    const note = createEntity({
      type: "note",
      title: "Ephemeral Note",
      body: "Temporary content",
    });

    assert.equal(deleteEntity(note.id), true);
    assert.equal(getEntity(note.id), null);
    assert.ok(!listEntities().some((e) => e.id === note.id));
    assert.ok(!searchEntities("Ephemeral").some((r) => r.id === note.id));

    const trashed = listTrashedEntities();
    assert.ok(trashed.some((e) => e.id === note.id));

    const restored = restoreEntity(note.id);
    assert.ok(restored);
    assert.equal(getEntity(note.id)?.id, note.id);
    assert.ok(searchEntities("Ephemeral").some((r) => r.id === note.id));

    assert.equal(deleteEntity(note.id), true);
    assert.ok(purgeTrash() >= 1);
    assert.equal(getEntity(note.id, { includeDeleted: true }), null);
  });

  it("searches tasks by title and assignee", () => {
    createTask({
      title: "Finalize Q1 OKR deck",
      assignee: "Maya Lin",
      priority: "high",
    });
    const byTitle = searchTasks("OKR");
    assert.ok(byTitle.some((t) => t.title.includes("OKR")));
    const byAssignee = searchTasks("Maya");
    assert.ok(byAssignee.some((t) => t.assignee === "Maya Lin"));
  });

  it("previews JSON imports and deduplicates by ID and Type+Title", () => {
    const existing = createEntity({
      type: "project",
      title: "Billing Revamp",
      status: "planned",
      body: "Original",
    });

    const importPayload = {
      version: 1,
      entities: [
        {
          id: "external-chatgpt-id",
          type: "project" as const,
          title: "billing revamp",
          status: "in_progress",
          horizon: "now" as const,
          quarter: "",
          meta: {},
          is_sample: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          body: "Updated from ChatGPT",
        },
        {
          id: "brand-new-note",
          type: "note" as const,
          title: "Brand New Note",
          status: "",
          horizon: "" as const,
          quarter: "",
          meta: {},
          is_sample: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          body: "Fresh",
        },
      ],
      tasks: [
        {
          id: "t-remap-1",
          title: "Ship billing",
          done: false,
          source_entity_id: null,
          source_line_index: null,
          project_id: "external-chatgpt-id",
          assignee: "",
          due_date: "",
          priority: "high" as const,
          is_sample: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    };

    const preview = previewJsonImport(importPayload);

    assert.equal(preview.counts.duplicateTitleEntities, 1);
    assert.equal(preview.counts.newEntities, 1);
    assert.equal(preview.entities[0].matchedEntityId, existing.id);

    const result = importAllJson(importPayload, { mode: "merge" });

    assert.equal(result.entitiesImported, 2);
    assert.equal(getEntity(existing.id)?.status, "in_progress");
    const task = listTasks().find((t) => t.id === "t-remap-1");
    assert.equal(task?.project_id, existing.id);
  });

  it("compiles a 1:1 prep brief and markdown agenda for a stakeholder", () => {
    const stk = createEntity({
      type: "stakeholder",
      title: "Priya Nair",
      meta: { role: "VP Eng", team: "Platform" },
    });
    createTask({
      title: "Sign off architecture RFC",
      assignee: "Priya Nair",
      priority: "high",
    });
    createEntity({
      type: "meeting",
      title: "Platform Sync",
      meta: {
        date: "2026-12-21",
        attendees: ["Priya Nair"],
        blockers: ["Waiting on staging cluster"],
        risks: [{ risk: "Migration window", impact: "2h downtime" }],
      },
    });

    const brief = getStakeholderPrepBrief(stk.id);
    assert.ok(brief);
    assert.ok(brief.assignedTasks.some((t) => t.title.includes("RFC")));
    assert.ok(brief.recentMeetings.length >= 1);
    const md = formatStakeholderPrepMarkdown(brief);
    assert.ok(md.includes("# 1:1 Prep — Priya Nair"));
    assert.ok(md.includes("Waiting on staging cluster"));
  });

  it("merges two stakeholders without losing tasks, metadata, links, or attendees", () => {
    const src = createEntity({
      type: "stakeholder",
      title: "Alex K.",
      meta: { email: "alex@example.com", team: "Core" },
      body: "Prefers async RFC reviews.\n#core",
    });
    const tgt = createEntity({
      type: "stakeholder",
      title: "Alex Kim",
      meta: { role: "Staff Engineer" },
      body: "Leads API gateway.",
    });

    const task = createTask({
      title: "Review gateway rate limits",
      assignee: "Alex K.",
    });
    const meeting = createEntity({
      type: "meeting",
      title: "Gateway Sync",
      body: "Discussed rollout with [[Alex K.]].",
      meta: { attendees: ["Alex K.", "Alex Kim"], owner: "Alex K." },
    });

    const res = mergeStakeholders(src.id, tgt.id);
    assert.equal(res.target.id, tgt.id);
    assert.equal(res.target.meta.role, "Staff Engineer");
    assert.equal(res.target.meta.email, "alex@example.com");
    assert.equal(res.target.meta.team, "Core");
    assert.ok(res.target.body.includes("Leads API gateway."));
    assert.ok(res.target.body.includes("Prefers async RFC reviews."));
    assert.ok(res.target.tags?.includes("core"));
    assert.equal(getEntity(src.id), null);

    const updatedTask = listTasks().find((t) => t.id === task.id)!;
    assert.equal(updatedTask.assignee, "Alex Kim");

    const updatedMeeting = getEntity(meeting.id)!;
    assert.ok(updatedMeeting.body.includes("[[Alex Kim]]"));
    assert.deepEqual(updatedMeeting.meta.attendees, ["Alex Kim"]);
    assert.equal(updatedMeeting.meta.owner, "Alex Kim");

    const backlinks = getBacklinks(tgt.id);
    assert.ok(backlinks.some((b) => b.source_id === meeting.id));
  });

  it("auto-archives done tasks older than 5 days", () => {
    const oldDone = createTask({ title: "Old completed task" });
    const recentDone = createTask({ title: "Recent completed task" });
    updateTask(oldDone.id, { done: true });
    updateTask(recentDone.id, { done: true });

    const sixDaysAgo = new Date(
      Date.now() - 6 * 24 * 60 * 60 * 1000
    ).toISOString();
    const twoDaysAgo = new Date(
      Date.now() - 2 * 24 * 60 * 60 * 1000
    ).toISOString();
    const db = getDb();
    db.prepare("UPDATE tasks SET updated_at = ? WHERE id = ?").run(
      sixDaysAgo,
      oldDone.id
    );
    db.prepare("UPDATE tasks SET updated_at = ? WHERE id = ?").run(
      twoDaysAgo,
      recentDone.id
    );

    const activeTasks = listTasks();
    assert.equal(activeTasks.some((t) => t.id === oldDone.id), false);
    assert.equal(activeTasks.some((t) => t.id === recentDone.id), true);

    const archivedTasks = listTasks({ archived: true });
    assert.equal(archivedTasks.some((t) => t.id === oldDone.id), true);
  });

  it("deletes meeting-synced tasks and removes their checkbox line from source markdown", () => {
    const meeting = createEntity({
      type: "meeting",
      title: "Task Delete Sync Test",
      body: "### Action Items\n- [ ] Keep this task\n- [ ] Delete this task\n",
    });
    const mtgTasks = listTasks().filter(
      (t) => t.source_entity_id === meeting.id
    );
    assert.equal(mtgTasks.length, 2);
    const toDelete = mtgTasks.find((t) => t.title.includes("Delete this task"))!;
    assert.equal(deleteTask(toDelete.id), true);

    const remaining = listTasks().filter(
      (t) => t.source_entity_id === meeting.id
    );
    assert.equal(remaining.length, 1);
    assert.ok(remaining[0].title.includes("Keep this task"));

    const updatedMeeting = getEntity(meeting.id)!;
    assert.equal(updatedMeeting.body.includes("Delete this task"), false);
    assert.equal(updatedMeeting.body.includes("Keep this task"), true);
  });

  it("merges two projects without losing tasks, decisions, slices, or links", () => {
    const srcProj = createEntity({
      type: "project",
      title: "Duplicate Onboarding",
      body: "Extra project notes.",
      status: "planned",
    });
    const tgtProj = createEntity({
      type: "project",
      title: "Main Onboarding",
      body: "Primary project notes.",
      status: "in_progress",
    });
    const task = createTask({
      title: "Ship duplicate project task",
      project_id: srcProj.id,
    });
    const decision = createEntity({
      type: "decision",
      title: "Onboarding Decision",
      status: "accepted",
      meta: { projectId: srcProj.id },
    });
    const slice = createEntity({
      type: "project",
      title: "Onboarding Slice 1",
      meta: { parentProjectId: srcProj.id },
    });
    const note = createEntity({
      type: "note",
      title: "Note referencing duplicate",
      body: "See [[Duplicate Onboarding]] for context.",
    });

    const res = mergeProjects(srcProj.id, tgtProj.id);
    assert.equal(res.target.id, tgtProj.id);
    assert.equal(getEntity(srcProj.id), null);
    assert.ok(res.target.body.includes("Extra project notes."));

    const updatedTask = listTasks().find((t) => t.id === task.id)!;
    assert.equal(updatedTask.project_id, tgtProj.id);
    assert.equal(getEntity(decision.id)!.meta.projectId, tgtProj.id);
    assert.equal(getEntity(slice.id)!.meta.parentProjectId, tgtProj.id);
    assert.ok(getEntity(note.id)!.body.includes("[[Main Onboarding]]"));
  });
});
