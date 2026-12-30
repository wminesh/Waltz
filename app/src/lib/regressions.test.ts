import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "waltz-regressions-"));
process.env.WALTZ_DB_PATH = path.join(tmpDir, "test.db");
process.env.WALTZ_SKIP_SEED = "1";

import {
  closeDb,
  createEntity,
  createTask,
  deleteEntity,
  deleteTask,
  exportAllJson,
  exportAllMarkdown,
  getBacklinks,
  getDb,
  getDeleteImpact,
  getEntity,
  getTaskById,
  getWorkspaceCounts,
  importAllJson,
  listTasks,
  listTasksForEntity,
  matchesPersonName,
  mergeProjects,
  mergeStakeholders,
  updateEntity,
  updateTask,
} from "./db";
import { matchesCurrentUser } from "./user";
import { parseMeetingReport } from "./meeting-report-parser";
import {
  groupProjectsWithSlices,
  matchesProjectFilter,
} from "./project-filter";
import { buildTeamsChatUrl } from "./teams";
import type { Entity } from "./types";

describe("Audit Regression Tests (P0 & P1 Bug Fixes)", () => {
  after(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("preserves source_entity_id when creating tasks from meetings", () => {
    const meeting = createEntity({
      type: "meeting",
      title: "Launch Readiness",
      body: "Summary",
    });
    const task = createTask({
      title: "Follow up on security sign-off",
      source_entity_id: meeting.id,
      priority: "high",
    });

    assert.equal(task.source_entity_id, meeting.id);
    const mtgTasks = listTasksForEntity(meeting.id, meeting.type, meeting.title);
    assert.ok(mtgTasks.some((t) => t.id === task.id));
  });

  it("clears optional metadata fields when patched with explicit null", () => {
    const parent = createEntity({ type: "project", title: "Parent Hub" });
    const slice = createEntity({
      type: "project",
      title: "Thin Slice A",
      meta: { parentProjectId: parent.id },
    });
    assert.equal(slice.meta.parentProjectId, parent.id);

    const detached = updateEntity(slice.id, {
      meta: { parentProjectId: null as unknown as undefined },
    });
    assert.equal(detached?.meta.parentProjectId, undefined);

    const stk = createEntity({
      type: "stakeholder",
      title: "Taylor Swift",
      meta: { email: "taylor@example.com", teamsLink: "taylor@example.com" },
    });
    const cleared = updateEntity(stk.id, {
      meta: {
        email: null as unknown as undefined,
        teamsLink: null as unknown as undefined,
      },
    });
    assert.equal(cleared?.meta.email, undefined);
    assert.equal(cleared?.meta.teamsLink, undefined);
  });

  it("preserves task IDs and metadata when inserting lines or deleting checkbox #1", () => {
    const meeting = createEntity({
      type: "meeting",
      title: "Line Shift Test",
      body: "Header\n- [ ] First action\n- [ ] Second action\n",
    });
    const initialTasks = listTasks({ source_entity_id: meeting.id });
    assert.equal(initialTasks.length, 2);

    const first = initialTasks.find((t) => t.title === "First action")!;
    const second = initialTasks.find((t) => t.title === "Second action")!;

    // Enrich second task with custom metadata
    updateTask(second.id, {
      assignee: "Priya Nair",
      due_date: "2027-01-15",
      priority: "high",
    });

    // Insert 2 lines above the checkboxes
    updateEntity(meeting.id, {
      body: "Header\nExtra line 1\nExtra line 2\n- [ ] First action\n- [ ] Second action\n",
    });

    const afterInsert = getTaskById(second.id);
    assert.ok(afterInsert, "Second task should keep the same ID after line shift");
    assert.equal(afterInsert.assignee, "Priya Nair");
    assert.equal(afterInsert.due_date, "2027-01-15");
    assert.equal(afterInsert.priority, "high");
    assert.equal(afterInsert.source_line_index, 4);

    // Delete the FIRST checkbox -> second shifts up by 1 and must keep all metadata
    assert.equal(deleteTask(first.id), true);
    const afterDelete = getTaskById(second.id);
    assert.ok(afterDelete, "Second task should survive deletion of first checkbox");
    assert.equal(afterDelete.assignee, "Priya Nair");
    assert.equal(afterDelete.due_date, "2027-01-15");
    assert.equal(afterDelete.priority, "high");
    assert.equal(afterDelete.source_line_index, 3);
  });

  it("syncs task title edits back to source markdown checkbox lines", () => {
    const note = createEntity({
      type: "note",
      title: "Title Sync Note",
      body: "- [ ] Original checkbox title\n",
    });
    const [task] = listTasks({ source_entity_id: note.id });
    updateTask(task.id, { title: "Updated checkbox title" });

    const refreshedNote = getEntity(note.id)!;
    assert.ok(refreshedNote.body.includes("- [ ] Updated checkbox title"));
  });

  it("prevents permanently purging active entities when requireTrashed is true", () => {
    const active = createEntity({
      type: "note",
      title: "Active Protected Note",
      body: "Important",
    });

    // Must refuse to purge an active (non-trashed) entity
    assert.equal(
      deleteEntity(active.id, { permanent: true, requireTrashed: true }),
      false
    );
    assert.ok(getEntity(active.id));

    // Soft-delete first, then purge succeeds
    assert.equal(deleteEntity(active.id), true);
    assert.equal(
      deleteEntity(active.id, { permanent: true, requireTrashed: true }),
      true
    );
    assert.equal(getEntity(active.id, { includeDeleted: true }), null);
  });

  it("preserves archived_at, parentProjectId, explicit tags, and copy task isolation on JSON import", () => {
    const parent = createEntity({ type: "project", title: "Root Project" });
    const slice = createEntity({
      type: "project",
      title: "Child Slice",
      meta: { parentProjectId: parent.id },
    });
    const archivedTask = createTask({
      title: "Old Done Task",
      project_id: parent.id,
    });
    const archivedTs = "2026-12-01T00:00:00.000Z";
    updateTask(archivedTask.id, { done: true, archived_at: archivedTs });

    const snapshot = exportAllJson();

    // Import snapshot with "copy" resolution for Root Project and Child Slice
    importAllJson(snapshot, {
      mode: "merge",
      resolutions: {
        [parent.id]: "copy",
        [slice.id]: "copy",
      },
    });

    // Original archived task must still belong to original parent and remain archived
    const origTask = getTaskById(archivedTask.id);
    assert.ok(origTask);
    assert.equal(origTask.project_id, parent.id);
    assert.equal(origTask.archived_at, archivedTs);

    // Copied slice should point to copied parent (not original parent)
    const allSlices = getDb()
      .prepare("SELECT id, meta FROM entities WHERE title = 'Child Slice'")
      .all() as Array<{ id: string; meta: string }>;
    assert.equal(allSlices.length, 2);
    const copiedSlice = allSlices.find((s) => s.id !== slice.id)!;
    const copiedParentId = JSON.parse(copiedSlice.meta).parentProjectId;
    assert.ok(copiedParentId);
    assert.notEqual(copiedParentId, parent.id);

    // Explicit tags on imported entities are preserved even when absent from body text
    importAllJson(
      {
        entities: [
          {
            id: "explicit-tag-note",
            type: "note",
            title: "Explicit Tag Note",
            body: "No hash tags in body",
            status: "",
            horizon: "",
            quarter: "",
            meta: {},
            is_sample: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            tags: ["roadmap", "q1"],
          },
        ],
        tasks: [],
      },
      { mode: "merge" }
    );
    const tagged = getEntity("explicit-tag-note")!;
    assert.ok(tagged.tags?.includes("roadmap"));
    assert.ok(tagged.tags?.includes("q1"));
  });

  it("deduplicates colliding filenames in exportAllMarkdown and excludes deleted links in exportAllJson", () => {
    createEntity({ type: "note", title: "Weekly Sync", body: "First" });
    createEntity({ type: "note", title: "Weekly Sync!", body: "Second" });

    const files = exportAllMarkdown();
    const paths = files.map((f) => f.path);
    assert.equal(new Set(paths).size, paths.length, "All ZIP paths must be unique");

    const a = createEntity({ type: "note", title: "Alive Source", body: "Links [[Doomed Target]]" });
    const b = createEntity({ type: "note", title: "Doomed Target", body: "" });
    // Creating b resolves incoming links from a automatically!
    assert.ok(getBacklinks(b.id).some((bl) => bl.source_id === a.id));

    deleteEntity(b.id); // soft-delete b
    const exported = exportAllJson();
    assert.equal(
      exported.links.some((l) => l.target_id === b.id || l.source_id === b.id),
      false
    );
  });

  it("updates decision stakeholders, aliased wiki-links, and preserves tags on merge", () => {
    const src = createEntity({
      type: "stakeholder",
      title: "Sam D.",
      body: "Old bio #legacy-tag",
    });
    const tgt = createEntity({
      type: "stakeholder",
      title: "Sam Davis",
      body: "Current bio",
    });
    const proj = createEntity({ type: "project", title: "Merge Target Proj" });
    const dec = createEntity({
      type: "decision",
      title: "Use SQLite WAL",
      meta: { projectId: proj.id, stakeholders: ["Sam D.", "Sam Davis"] },
      body: "Reviewed with [[Sam D.|Sam]].",
    });

    const res = mergeStakeholders(src.id, tgt.id);
    assert.ok(res.target.tags?.includes("legacy-tag"));

    const updatedDec = getEntity(dec.id)!;
    assert.deepEqual(updatedDec.meta.stakeholders, ["Sam Davis"]);
    assert.ok(updatedDec.body.includes("[[Sam Davis|Sam]]"));

    // Merging a slice into a top-level project must NOT demote the top-level target
    const parent = createEntity({ type: "project", title: "Big Initiative" });
    const slice = createEntity({
      type: "project",
      title: "Small Slice",
      meta: { parentProjectId: parent.id },
    });
    const topTarget = createEntity({
      type: "project",
      title: "Standalone Top Project",
    });
    const mergedProj = mergeProjects(slice.id, topTarget.id);
    assert.equal(mergedProj.target.meta.parentProjectId, undefined);
  });

  it("indexes meta.meetingId backlinks and computes accurate workspace counts", () => {
    const mtg = createEntity({ type: "meeting", title: "Arch Council" });
    const proj = createEntity({ type: "project", title: "Core Infra" });
    const dec = createEntity({
      type: "decision",
      title: "Adopt Drizzle",
      meta: { projectId: proj.id, meetingId: mtg.id },
      body: "",
    });
    const mtgBacklinks = getBacklinks(mtg.id);
    assert.ok(mtgBacklinks.some((b) => b.source_id === dec.id));

    const counts = getWorkspaceCounts();
    assert.ok(counts.totalEntities > 0);
    assert.equal(typeof counts.openTasks, "number");
    assert.equal(typeof counts.trashedEntities, "number");
  });

  it("avoids short-substring false positives in user and person name matching", () => {
    assert.equal(matchesCurrentUser("Minesh Wadhwa"), true);
    assert.equal(matchesCurrentUser("Minesh"), true);
    assert.equal(matchesCurrentUser("me"), true);
    assert.equal(matchesCurrentUser("in"), false);
    assert.equal(matchesCurrentUser("ad"), false);
    assert.equal(matchesCurrentUser("wa"), false);
    assert.equal(matchesCurrentUser("M"), false);

    assert.equal(matchesPersonName("Priya", "Priya Nair"), true);
    assert.equal(matchesPersonName("al", "Alice Kim"), false);
    assert.equal(matchesPersonName("an", "Dan Brown"), false);
  });

  it("parses human-readable meeting dates without UTC off-by-one shift and preserves wiki aliases in pipe tables", () => {
    const report = parseMeetingReport(`
## 1. Meeting Information
| Details | Value |
| --- | --- |
| Topic | Timezone Safe Sync |
| Date | December 23, 2026 |
| Participants | Alice Kim |

## 2. Action Item Summary
| ID | Action Item | Owner | Due Date | Status | Blocker | Linked Decision(s) |
| --- | --- | --- | --- | --- | --- | --- |
| A-001 | Review [[Project Alpha|Alpha]] spec | Alice Kim | December 28, 2026 | Open | None | D-001 |
`);
    assert.equal(report.date, "2026-12-23");
    assert.equal(report.actionItems.length, 1);
    assert.equal(report.actionItems[0].title, "Review [[Project Alpha|Alpha]] spec");
    assert.equal(report.actionItems[0].owner, "Alice Kim");
    assert.equal(report.actionItems[0].dueDate, "2026-12-28");
  });

  it("handles cyclic and multi-level project slices without dropping items", () => {
    const mk = (id: string, title: string, parentProjectId?: string): Entity => ({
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
    });

    const a = mk("a", "Cycle A", "b");
    const b = mk("b", "Cycle B", "a");
    const root = mk("r", "Root");
    const child = mk("c", "Level 1", "r");
    const grandchild = mk("g", "Level 2", "c");
    const list = [a, b, root, child, grandchild];

    const grouped = groupProjectsWithSlices(list);
    assert.equal(grouped.length, 5, "No projects should be dropped");
    assert.equal(matchesProjectFilter("g", "r", list), true);
    assert.equal(matchesProjectFilter("a", "r", list), false);
  });

  it("strictly validates Teams hostname before appending query params", () => {
    const spoofed = "https://teams.microsoft.com.evil.com/l/chat?x=1";
    const result = buildTeamsChatUrl(spoofed, "Secret reminder");
    assert.equal(result, spoofed);
  });

  it("enforces projectId on new/imported/converted meetings while allowing legacy unlinked edits", async () => {
    const { NextRequest } = await import("next/server");
    const entitiesRoute = await import("../app/api/entities/route");
    const entityByIdRoute = await import("../app/api/entities/[id]/route");
    const importRoute = await import("../app/api/meetings/import/route");

    const proj = createEntity({
      type: "project",
      title: "Meeting Guard Project",
      status: "in_progress",
      horizon: "now",
    });

    // POST /api/entities without projectId -> 400
    const badCreateReq = new NextRequest("http://localhost/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "meeting",
        title: "Unlinked Meeting",
        meta: { date: "2026-12-24" },
      }),
    });
    const badCreateRes = await entitiesRoute.POST(badCreateReq);
    assert.equal(badCreateRes.status, 400);

    // POST /api/entities with projectId -> 201
    const goodCreateReq = new NextRequest("http://localhost/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "meeting",
        title: "Linked Meeting",
        meta: { date: "2026-12-24", projectId: proj.id },
      }),
    });
    const goodCreateRes = await entitiesRoute.POST(goodCreateReq);
    assert.equal(goodCreateRes.status, 201);
    const { entity: createdMtg } = (await goodCreateRes.json()) as {
      entity: Entity;
    };
    assert.equal(createdMtg.meta.projectId, proj.id);

    // PATCH clearing projectId -> 400
    const clearReq = new NextRequest(
      `http://localhost/api/entities/${createdMtg.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meta: { projectId: "" } }),
      }
    );
    const clearRes = await entityByIdRoute.PATCH(clearReq, {
      params: Promise.resolve({ id: createdMtg.id }),
    });
    assert.equal(clearRes.status, 400);

    // Legacy unlinked meeting can still be renamed without projectId
    const legacyMtg = createEntity({
      type: "meeting",
      title: "Legacy Unlinked Meeting",
      meta: { date: "2026-12-20" },
    });
    const legacyEditReq = new NextRequest(
      `http://localhost/api/entities/${legacyMtg.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Legacy Unlinked Renamed" }),
      }
    );
    const legacyEditRes = await entityByIdRoute.PATCH(legacyEditReq, {
      params: Promise.resolve({ id: legacyMtg.id }),
    });
    assert.equal(legacyEditRes.status, 200);

    // POST /api/meetings/import commit without projectId/newProjectTitle -> 400
    const badImportReq = new NextRequest(
      "http://localhost/api/meetings/import",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "commit",
          text: "## 1. Meeting Information\n| Topic | Test |\n| Date | 2026-12-24 |\n",
        }),
      }
    );
    const badImportRes = await importRoute.POST(badImportReq);
    assert.equal(badImportRes.status, 400);
  });

  it("supports creating tasks from notes and converting notes to tasks", () => {
    const note = createEntity({
      type: "capture",
      title: "Follow up on Q1 capacity plan",
      body: "Check headcount numbers",
      status: "unprocessed",
    });

    // Add task from note (keeps note active, links source_entity_id)
    const linkedTask = createTask({
      title: note.title,
      source_entity_id: note.id,
    });
    assert.equal(linkedTask.source_entity_id, note.id);
    assert.ok(getEntity(note.id));

    // Convert note to task (creates task and soft-deletes note)
    const convertedTask = createTask({ title: note.title });
    const deleted = deleteEntity(note.id);
    assert.equal(deleted, true);
    assert.equal(getEntity(note.id), null);
    assert.equal(convertedTask.title, "Follow up on Q1 capacity plan");
  });

  it("cascades stakeholder renames to tasks, attendees, decision stakeholders, project owners, and wiki-links", () => {
    const person = createEntity({
      type: "stakeholder",
      title: "Alex Old",
      meta: { role: "PM" },
    });
    const proj = createEntity({
      type: "project",
      title: "Cascade Project",
      status: "in_progress",
      horizon: "now",
      meta: { owner: "Alex Old" },
      body: "Owner is [[Alex Old|Alex]].",
    });
    const mtg = createEntity({
      type: "meeting",
      title: "Cascade Sync",
      meta: {
        date: "2026-12-24",
        projectId: proj.id,
        attendees: ["Alex Old", "Jordan"],
      },
      body: "Discussed with [[Alex Old]].",
    });
    const dec = createEntity({
      type: "decision",
      title: "Cascade Decision",
      status: "accepted",
      meta: {
        projectId: proj.id,
        meetingId: mtg.id,
        stakeholders: ["[[Alex Old]]"],
      },
    });
    const task = createTask({
      title: "Follow up",
      assignee: "alex old",
      project_id: proj.id,
      source_entity_id: mtg.id,
    });

    const renamed = updateEntity(person.id, { title: "Alex New" });
    assert.equal(renamed?.title, "Alex New");

    const updatedTask = getTaskById(task.id)!;
    assert.equal(updatedTask.assignee, "Alex New");

    const updatedProj = getEntity(proj.id)!;
    assert.equal(updatedProj.meta.owner, "Alex New");
    assert.ok(updatedProj.body.includes("[[Alex New|Alex]]"));

    const updatedMtg = getEntity(mtg.id)!;
    assert.deepEqual(updatedMtg.meta.attendees, ["Alex New", "Jordan"]);
    assert.ok(updatedMtg.body.includes("[[Alex New]]"));

    const updatedDec = getEntity(dec.id)!;
    assert.deepEqual(updatedDec.meta.stakeholders, ["Alex New"]);
  });

  it("treats tasks tagged to soft-deleted projects as unlinked and supports unlink vs cascade delete", () => {
    const proj = createEntity({
      type: "project",
      title: "Delete Test Project",
      status: "in_progress",
      horizon: "now",
    });
    const slice = createEntity({
      type: "project",
      title: "Delete Test Slice",
      status: "planned",
      horizon: "now",
      meta: { parentProjectId: proj.id },
    });
    const mtg = createEntity({
      type: "meeting",
      title: "Delete Test Meeting",
      meta: { date: "2026-12-30", projectId: proj.id },
    });
    const dec = createEntity({
      type: "decision",
      title: "Delete Test Decision",
      status: "accepted",
      meta: { projectId: proj.id, meetingId: mtg.id },
    });
    const task = createTask({
      title: "Task on deleted project",
      project_id: proj.id,
      source_entity_id: mtg.id,
    });

    const impact = getDeleteImpact(proj.id);
    assert.deepEqual(impact, {
      slices: 1,
      meetings: 1,
      decisions: 1,
      tasks: 1,
      total: 4,
    });

    // Legacy soft-delete without childAction still hides project_id in TASK_SELECT
    deleteEntity(proj.id);
    const taskAfterSoftDelete = getTaskById(task.id)!;
    assert.equal(taskAfterSoftDelete.project_id, null);
    assert.equal(taskAfterSoftDelete.project_title, null);

    // Unlink mode on meeting keeps decision and task active without meeting link
    deleteEntity(mtg.id, { childAction: "unlink" });
    assert.equal(getEntity(mtg.id), null);
    assert.equal(getEntity(dec.id)?.meta.meetingId, undefined);
    assert.equal(getTaskById(task.id)?.source_entity_id, null);

    // Cascade mode on a fresh project trashes children and deletes linked tasks
    const proj2 = createEntity({
      type: "project",
      title: "Cascade Delete Project",
      status: "in_progress",
      horizon: "now",
    });
    const dec2 = createEntity({
      type: "decision",
      title: "Cascade Delete Decision",
      status: "proposed",
      meta: { projectId: proj2.id },
    });
    const task2 = createTask({
      title: "Cascade Delete Task",
      project_id: proj2.id,
    });

    deleteEntity(proj2.id, { childAction: "cascade" });
    assert.equal(getEntity(proj2.id), null);
    assert.equal(getEntity(dec2.id), null);
    assert.equal(getTaskById(task2.id), null);
    assert.equal(getEntity(slice.id)?.title, "Delete Test Slice");
  });

  it("prevents tasks from linking to decision entities via createTask or importAllJson", () => {
    const proj = createEntity({
      type: "project",
      title: "Decision Guard Project",
      status: "in_progress",
      horizon: "now",
    });
    const dec = createEntity({
      type: "decision",
      title: "Decision Guard",
      status: "accepted",
      meta: { projectId: proj.id },
    });

    const directTask = createTask({
      title: "Direct task with decision source",
      source_entity_id: dec.id,
      project_id: proj.id,
    });
    assert.equal(directTask.source_entity_id, null);
    assert.equal(directTask.project_id, proj.id);

    const now = "2026-12-30T00:00:00.000Z";
    importAllJson(
      {
        entities: [
          {
            id: "imp-proj-dec-guard",
            type: "project",
            title: "Imported Project",
            body: "",
            status: "in_progress",
            horizon: "now",
            quarter: "",
            meta: {},
            is_sample: 0,
            created_at: now,
            updated_at: now,
          },
          {
            id: "imp-dec-guard",
            type: "decision",
            title: "Imported Decision",
            body: "",
            status: "accepted",
            horizon: "",
            quarter: "",
            meta: { projectId: "imp-proj-dec-guard" },
            is_sample: 0,
            created_at: now,
            updated_at: now,
          },
        ],
        tasks: [
          {
            id: "imp-task-dec-guard",
            title: "Imported task pointing to decision",
            done: false,
            source_entity_id: "imp-dec-guard",
            source_line_index: null,
            project_id: null,
            assignee: "",
            due_date: "",
            priority: "medium",
            is_sample: 0,
            created_at: now,
            updated_at: now,
          },
        ],
      },
      { mode: "merge" }
    );

    const importedTask = getTaskById("imp-task-dec-guard")!;
    assert.equal(importedTask.source_entity_id, null);
    assert.equal(importedTask.project_id, "imp-proj-dec-guard");
  });
});
