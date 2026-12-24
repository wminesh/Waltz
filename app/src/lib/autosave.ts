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
  if (path.basename(process.cwd()) === "app") {
    return path.resolve(process.cwd(), "..", "data", "autosave", "waltz-latest.json");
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

  try {
    fs.writeFileSync(tmpPath, json, "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure
    }
    throw err;
  }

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

/**
 * Reads and parses the autosave snapshot file once, returning both status metadata and payload.
 */
export function readAutosaveWithStatus(): {
  status: AutosaveStatus;
  payload: JsonImportPayload | null;
} {
  const filePath = getAutosaveFilePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return {
      status: {
        exists: false,
        filePath,
        savedAt: null,
        sizeBytes: 0,
        counts: null,
      },
      payload: null,
    };
  }

  try {
    const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8");
    const parsed = JSON.parse(raw) as ReturnType<typeof exportAllJson>;
    if (!parsed || !Array.isArray(parsed.entities)) {
      return {
        status: {
          exists: false,
          filePath,
          savedAt: null,
          sizeBytes: 0,
          counts: null,
        },
        payload: null,
      };
    }

    return {
      status: {
        exists: true,
        filePath,
        savedAt: parsed.exported_at || stat.mtime.toISOString(),
        sizeBytes: stat.size,
        counts: parsed.counts || {
          entities: parsed.entities.length,
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks.length : 0,
          links: Array.isArray(parsed.links) ? parsed.links.length : 0,
          tags: Array.isArray(parsed.tags) ? parsed.tags.length : 0,
        },
      },
      payload: parsed,
    };
  } catch {
    return {
      status: {
        exists: false,
        filePath,
        savedAt: null,
        sizeBytes: 0,
        counts: null,
      },
      payload: null,
    };
  }
}

export function readAutosaveSnapshot(): JsonImportPayload | null {
  return readAutosaveWithStatus().payload;
}

export function getAutosaveStatus(): AutosaveStatus {
  return readAutosaveWithStatus().status;
}
