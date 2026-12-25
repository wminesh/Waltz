import type Database from "better-sqlite3";
import { SEED_ENTITIES } from "./seed-data";

export function seedDatabase(
  db: Database.Database,
  reindexFn: (db: Database.Database, entityId: string) => void
) {
  const baseTime = Date.now();
  const iso = (offsetHours: number) =>
    new Date(baseTime - offsetHours * 3600 * 1000).toISOString();

  const insertEntity = db.prepare(
    `INSERT INTO entities (id, type, title, body, status, horizon, quarter, meta, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  for (const item of SEED_ENTITIES) {
    const ts = iso(item.offsetHours);
    insertEntity.run(
      item.id,
      item.type,
      item.title,
      item.body,
      item.status,
      item.horizon,
      item.quarter,
      JSON.stringify(item.meta),
      ts,
      ts
    );
  }

  // Reindex all seeded entities so links, tags, FTS5, and markdown checkbox tasks are populated
  for (const item of SEED_ENTITIES) {
    reindexFn(db, item.id);
  }
}
