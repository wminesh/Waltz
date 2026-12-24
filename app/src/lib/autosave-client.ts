import type { JsonImportPayload } from "./db";

export interface BrowserAutosaveCounts {
  entities: number;
  tasks: number;
  links: number;
  tags: number;
}

export interface BrowserAutosaveRecord {
  savedAt: string;
  counts: BrowserAutosaveCounts;
  payload: JsonImportPayload;
}

export interface BrowserAutosaveMeta {
  savedAt: string;
  counts: BrowserAutosaveCounts;
  storage: "indexeddb" | "localstorage";
}

const DB_NAME = "waltz-autosave";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";
const LATEST_KEY = "latest";
const META_KEY = "waltz-autosave-meta";
const FALLBACK_KEY = "waltz-autosave-payload";
const ENABLED_KEY = "waltz-autosave-enabled";

function openAutosaveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

function deriveCounts(payload: JsonImportPayload): BrowserAutosaveCounts {
  const maybeCounts = (payload as { counts?: Partial<BrowserAutosaveCounts> }).counts;
  return {
    entities: maybeCounts?.entities ?? payload.entities.length,
    tasks: maybeCounts?.tasks ?? (payload.tasks?.length || 0),
    links: maybeCounts?.links ?? (payload.links?.length || 0),
    tags: maybeCounts?.tags ?? 0,
  };
}

export function isAutosaveEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(ENABLED_KEY);
    return raw !== "false";
  } catch {
    return true;
  }
}

export function setAutosaveEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ENABLED_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getBrowserAutosaveMeta(): BrowserAutosaveMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BrowserAutosaveMeta;
  } catch {
    return null;
  }
}

export async function saveBrowserSnapshot(
  payload: JsonImportPayload
): Promise<BrowserAutosaveMeta> {
  const savedAt = payload.exported_at || new Date().toISOString();
  const counts = deriveCounts(payload);
  const record: BrowserAutosaveRecord = { savedAt, counts, payload };

  let storage: "indexeddb" | "localstorage" = "indexeddb";

  let db: IDBDatabase | null = null;
  try {
    db = await openAutosaveDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record, LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB write aborted"));
    });
  } catch {
    storage = "localstorage";
    try {
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(record));
    } catch {
      // Local disk autosave already succeeded; don't crash on localStorage quota
    }
  } finally {
    db?.close();
  }

  const meta: BrowserAutosaveMeta = { savedAt, counts, storage };
  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore quota errors on metadata write
  }
  return meta;
}

export async function loadBrowserSnapshot(): Promise<BrowserAutosaveRecord | null> {
  if (typeof window === "undefined") return null;

  let db: IDBDatabase | null = null;
  try {
    db = await openAutosaveDb();
    const record = await new Promise<BrowserAutosaveRecord | null>(
      (resolve, reject) => {
        const tx = db!.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(LATEST_KEY);
        req.onsuccess = () =>
          resolve((req.result as BrowserAutosaveRecord | undefined) ?? null);
        req.onerror = () =>
          reject(req.error || new Error("IndexedDB read failed"));
      }
    );
    if (record && record.payload && Array.isArray(record.payload.entities)) {
      return record;
    }
  } catch {
    // Fall through to localStorage fallback
  } finally {
    db?.close();
  }

  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BrowserAutosaveRecord;
    if (parsed && parsed.payload && Array.isArray(parsed.payload.entities)) {
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }

  return null;
}
