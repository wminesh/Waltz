import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  appendActivityEntry,
  clearActivityLog,
  extractEntityPatchDetails,
  extractTaskPatchDetails,
  MAX_ACTIVITY_ENTRIES,
  readActivityEntries,
} from "./activity-log";

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe("activity-log helpers", () => {
  const origWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = {
      localStorage: makeMemoryStorage(),
      sessionStorage: makeMemoryStorage(),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });

  afterEach(() => {
    (globalThis as { window?: unknown }).window = origWindow;
  });

  it("extracts structured details from entity and task patches", () => {
    const entityDetails = extractEntityPatchDetails({
      title: "New Title",
      status: "in_progress",
      horizon: "now",
      quarter: "Q1 2027",
      body: "Updated content",
      meta: {
        date: "2026-12-30",
        attendees: ["Alice", "Bob"],
        email: null,
      },
    });
    assert.ok(entityDetails.some((d) => d.summary === 'Title: "New Title"'));
    assert.ok(entityDetails.some((d) => d.summary === "Status → in_progress"));
    assert.ok(entityDetails.some((d) => d.summary === "Attendees (2)"));
    assert.ok(entityDetails.some((d) => d.summary === "Cleared email"));

    const taskDetails = extractTaskPatchDetails({
      done: true,
      assignee: "Alice Kim",
      due_date: "2026-12-31",
      priority: "high",
      project_id: "",
    });
    assert.ok(taskDetails.some((d) => d.summary === "Marked completed"));
    assert.ok(taskDetails.some((d) => d.summary === "Assignee → Alice Kim"));
    assert.ok(taskDetails.some((d) => d.summary === "Project → No Project"));
  });

  it("caps stored entries at 200 and supports clearing by session or all", () => {
    for (let i = 0; i < MAX_ACTIVITY_ENTRIES + 15; i++) {
      appendActivityEntry({
        elementType: "task",
        action: "created",
        targetTitle: `Task ${i}`,
        details: [],
      });
    }
    const entries = readActivityEntries();
    assert.equal(entries.length, MAX_ACTIVITY_ENTRIES);
    assert.equal(entries[0].targetTitle, `Task ${MAX_ACTIVITY_ENTRIES + 14}`);

    // Add an entry from another session, then clear only current session
    appendActivityEntry({
      sessionId: "older-session",
      sessionStartedAt: "2026-12-29T10:00:00Z",
      elementType: "project",
      action: "updated",
      targetTitle: "Older Project",
      details: [{ field: "status", summary: "Status → shipped" }],
    });
    clearActivityLog("session");
    const afterSessionClear = readActivityEntries();
    assert.equal(afterSessionClear.length, 1);
    assert.equal(afterSessionClear[0].targetTitle, "Older Project");

    clearActivityLog("all");
    assert.equal(readActivityEntries().length, 0);
  });
});
