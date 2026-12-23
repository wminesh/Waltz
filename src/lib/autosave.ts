import fs from "node:fs";
import path from "node:path";
import { exportAllJson, type JsonImportPayload } from "./db";

export interface AutosaveStatus {
  exists: boolean;
  filePath: string;
  savedAt: string | null;
  sizeBytes: number;
  counts: {
    entities: number;
    tasks: number;
    links: number;
    tags: number;
  } | null;
}

export function getAutosaveFilePath(): string {
  if (process.env.WALTZ_AUTOSAVE_PATH) {
    return process.env.WALTZ_AUTOSAVE_PATH;
  }
  const dbPath = process.env.WALTZ_DB_PATH;
  if (dbPath && dbPath !== ":memory:") {
    return path.join(path.dirname(dbPath), "autosave", "waltz-latest.json");
  }
  return path.join(process.cwd(), "data", "autosave", "waltz-latest.json");
}

export function writeAutosaveSnapshot(): {
  status: AutosaveStatus;
  payload: ReturnType<typeof exportAllJson>;
} {
  const filePath = getAutosaveFilePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const payload = exportAllJson();
  const json = JSON.stringify(payload, null, 2);
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;

  fs.writeFileSync(tmpPath, json, "utf8");
  fs.renameSync(tmpPath, filePath);

  const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
  return {
    status: {
      exists: true,
      filePath,
      savedAt: payload.exported_at,
      sizeBytes: stat.size,
      counts: payload.counts,
    },
    payload,
  };
}

export function readAutosaveSnapshot(): JsonImportPayload | null {
  const filePath = getAutosaveFilePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
    const parsed = JSON.parse(raw) as JsonImportPayload;
    if (!parsed || !Array.isArray(parsed.entities)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getAutosaveStatus(): AutosaveStatus {
  const filePath = getAutosaveFilePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return {
      exists: false,
      filePath,
      savedAt: null,
      sizeBytes: 0,
      counts: null,
    };
  }

  try {
    const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
    const parsed = JSON.parse(raw) as ReturnType<typeof exportAllJson>;
    return {
      exists: true,
      filePath,
      savedAt: parsed.exported_at || stat.mtime.toISOString(),
      sizeBytes: stat.size,
      counts: parsed.counts || {
        entities: Array.isArray(parsed.entities) ? parsed.entities.length : 0,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks.length : 0,
        links: Array.isArray(parsed.links) ? parsed.links.length : 0,
        tags: Array.isArray(parsed.tags) ? parsed.tags.length : 0,
      },
    };
  } catch {
    return {
      exists: false,
      filePath,
      savedAt: null,
      sizeBytes: 0,
      counts: null,
    };
  }
}
