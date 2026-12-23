import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.WALTZ_SKIP_SEED = "1";

import { createEntity, getDb, importAllJson } from "./db";
import {
  getAutosaveFilePath,
  getAutosaveStatus,
  readAutosaveSnapshot,
  writeAutosaveSnapshot,
} from "./autosave";

describe("local JSON autosave", () => {
  let tmpDir: string;
  let prevDbPath: string | undefined;
  let prevAutosavePath: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "waltz-autosave-test-"));
    prevDbPath = process.env.WALTZ_DB_PATH;
    prevAutosavePath = process.env.WALTZ_AUTOSAVE_PATH;
    process.env.WALTZ_DB_PATH = path.join(tmpDir, "waltz.db");
    delete process.env.WALTZ_AUTOSAVE_PATH;
    getDb();
  });

  afterEach(() => {
    if (prevDbPath === undefined) delete process.env.WALTZ_DB_PATH;
    else process.env.WALTZ_DB_PATH = prevDbPath;

    if (prevAutosavePath === undefined) delete process.env.WALTZ_AUTOSAVE_PATH;
    else process.env.WALTZ_AUTOSAVE_PATH = prevAutosavePath;

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("writes an atomic JSON snapshot and reads it back for restore", () => {
    const initialStatus = getAutosaveStatus();
    assert.equal(initialStatus.exists, false);
    assert.equal(
      getAutosaveFilePath(),
      path.join(tmpDir, "autosave", "waltz-latest.json")
    );

    const created = createEntity({
      type: "note",
      title: "Autosave Verification Note",
      body: "Checking local JSON persistence #backup",
    });

    const { status, payload } = writeAutosaveSnapshot();
    assert.equal(status.exists, true);
    assert.ok(status.sizeBytes > 0);
    assert.equal(status.counts?.entities, 1);
    assert.equal(payload.entities.length, 1);
    assert.equal(payload.entities[0].id, created.id);

    const readStatus = getAutosaveStatus();
    assert.equal(readStatus.exists, true);
    assert.equal(readStatus.counts?.entities, 1);

    const snapshot = readAutosaveSnapshot();
    assert.ok(snapshot);
    assert.equal(snapshot.entities.length, 1);
    assert.equal(snapshot.entities[0].title, "Autosave Verification Note");

    // Verify snapshot can be restored via importAllJson
    const restoreRes = importAllJson(snapshot, { mode: "replace" });
    assert.equal(restoreRes.entitiesImported, 1);
  });
});
