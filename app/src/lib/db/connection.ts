import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { seedDatabase } from "../seed";
import { reindexEntity } from "./indexing";

const SCHEMA_VERSION = 5;

const globalForDb = globalThis as unknown as {
  __waltzDb?: Database.Database;
  __waltzDbPath?: string;
  __waltzSchemaVersion?: number;
};

export function getDbPath(): string {
  if (process.env.WALTZ_DB_PATH) {
    return process.env.WALTZ_DB_PATH;
  }
  if (path.basename(process.cwd()) === "app") {
    return path.resolve(process.cwd(), "..", "data", "waltz.db");
  }
  return path.join(process.cwd(), "data", "waltz.db");
}

export function closeDb(): void {
  if (globalForDb.__waltzDb) {
    try {
      globalForDb.__waltzDb.close();
    } catch {
      // Ignore already-closed handle errors
    }
    globalForDb.__waltzDb = undefined;
    globalForDb.__waltzDbPath = undefined;
    globalForDb.__waltzSchemaVersion = undefined;
  }
}

export function getDb(): Database.Database {
  const dbPath = getDbPath();
  if (globalForDb.__waltzDb && globalForDb.__waltzDbPath === dbPath) {
    if (globalForDb.__waltzSchemaVersion !== SCHEMA_VERSION) {
      initSchema(globalForDb.__waltzDb);
      globalForDb.__waltzSchemaVersion = SCHEMA_VERSION;
    }
    return globalForDb.__waltzDb;
  }

  // Close any previous database handle before opening a different path
  if (globalForDb.__waltzDb && globalForDb.__waltzDbPath !== dbPath) {
    closeDb();
  }

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  initSchema(db);

  if (process.env.WALTZ_SKIP_SEED !== "1") {
    const countRow = db
      .prepare("SELECT COUNT(*) as cnt FROM entities")
      .get() as { cnt: number };
    if (countRow.cnt === 0) {
      const seedTx = db.transaction(() => {
        seedDatabase(db, reindexEntity);
      });
      seedTx();
    }
  }

  globalForDb.__waltzDb = db;
  globalForDb.__waltzDbPath = dbPath;
  globalForDb.__waltzSchemaVersion = SCHEMA_VERSION;
  return db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '',
      horizon TEXT NOT NULL DEFAULT '',
      quarter TEXT NOT NULL DEFAULT '',
      meta TEXT NOT NULL DEFAULT '{}',
      is_sample INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_updated ON entities(updated_at DESC);

    CREATE TABLE IF NOT EXISTS links (
      source_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_title TEXT NOT NULL,
      context_snippet TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (source_id, target_id),
      FOREIGN KEY (source_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (target_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_id);

    CREATE TABLE IF NOT EXISTS tags (
      entity_id TEXT NOT NULL,
      tag TEXT NOT NULL,
      PRIMARY KEY (entity_id, tag),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      source_entity_id TEXT,
      source_line_index INTEGER,
      project_id TEXT,
      assignee TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium',
      is_sample INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (source_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES entities(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_done ON tasks(done);
    CREATE INDEX IF NOT EXISTS idx_tasks_source ON tasks(source_entity_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
      entity_id UNINDEXED,
      type UNINDEXED,
      title,
      body,
      tags_text,
      meta_text
    );
  `);

  const entityCols = db
    .prepare("PRAGMA table_info(entities)")
    .all() as Array<{ name: string }>;
  if (!entityCols.some((c) => c.name === "deleted_at")) {
    db.exec("ALTER TABLE entities ADD COLUMN deleted_at TEXT DEFAULT NULL");
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at)"
  );

  const taskCols = db
    .prepare("PRAGMA table_info(tasks)")
    .all() as Array<{ name: string }>;
  if (!taskCols.some((c) => c.name === "archived_at")) {
    db.exec("ALTER TABLE tasks ADD COLUMN archived_at TEXT DEFAULT NULL");
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_tasks_archived ON tasks(archived_at)"
  );
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id)"
  );

  const prevVersion = Number(db.pragma("user_version", { simple: true }) || 0);
  if (prevVersion < 5) {
    const staleRows = db
      .prepare(
        "SELECT id FROM entities WHERE deleted_at IS NULL AND type IN ('meeting', 'project', 'decision')"
      )
      .all() as Array<{ id: string }>;
    for (const row of staleRows) {
      reindexEntity(db, row.id, { skipTaskSync: true });
    }
  }

  // Ensure tasks are never linked to decision entities (preserve project_id if missing)
  const decisionLinkedTasks = db
    .prepare(
      `SELECT t.id, t.project_id, e.meta
       FROM tasks t
       JOIN entities e ON e.id = t.source_entity_id
       WHERE e.type = 'decision'`
    )
    .all() as Array<{ id: string; project_id: string | null; meta: string }>;
  if (decisionLinkedTasks.length > 0) {
    const unlinkTask = db.prepare(
      "UPDATE tasks SET source_entity_id = NULL, source_line_index = NULL, project_id = ? WHERE id = ?"
    );
    for (const row of decisionLinkedTasks) {
      let nextProjectId = row.project_id;
      if (!nextProjectId) {
        try {
          const m = JSON.parse(row.meta || "{}") as { projectId?: string };
          if (m.projectId) nextProjectId = m.projectId;
        } catch {
          // Ignore malformed meta JSON
        }
      }
      unlinkTask.run(nextProjectId, row.id);
    }
  }

  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}
