"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { JsonImportPayload } from "@/lib/db";
import {
  getBrowserAutosaveMeta,
  isAutosaveEnabled,
  saveBrowserSnapshot,
  setAutosaveEnabled,
  type BrowserAutosaveCounts,
} from "@/lib/autosave-client";
import { installStaticFetch } from "@/lib/static-api";
import { isStaticMode } from "@/lib/static-mode";

installStaticFetch();

const AUTOSAVE_INTERVAL_MS = 30_000;
const AUTOSAVE_DEBOUNCE_MS = 2_000;
const THEME_STORAGE_KEY = "waltz-theme";

export type ThemePreference = "system" | "light" | "dark";

export interface UndoToastState {
  id: string;
  label: string;
  onUndo: () => Promise<void> | void;
}

// Lightweight pub/sub store for theme preference + system dark mode (avoids setState-in-effect & hydration mismatches)
const themeListeners = new Set<() => void>();
function emitThemeChange() {
  for (const listener of themeListeners) listener();
}

function subscribeTheme(callback: () => void): () => void {
  themeListeners.add(callback);
  const media =
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  const onMediaChange = () => callback();
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) callback();
  };
  media?.addEventListener("change", onMediaChange);
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(callback);
    media?.removeEventListener("change", onMediaChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getThemePreferenceSnapshot(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // ignore
  }
  return "system";
}

function getResolvedThemeSnapshot(): "dark" | "light" {
  const pref = getThemePreferenceSnapshot();
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

// Pub/sub store for autosave enabled toggle
const autosavePrefListeners = new Set<() => void>();
function subscribeAutosavePref(callback: () => void): () => void {
  autosavePrefListeners.add(callback);
  return () => {
    autosavePrefListeners.delete(callback);
  };
}

export interface ThemeContextValue {
  theme: "dark" | "light";
  themePreference: ThemePreference;
  cycleTheme: () => void;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
}

export interface AutosaveContextValue {
  autosaveEnabled: boolean;
  toggleAutosave: () => void;
  autosaveState: "idle" | "saving" | "saved" | "error";
  lastAutosavedAt: string | null;
  autosaveCounts: BrowserAutosaveCounts | null;
  autosaveStorage: "indexeddb" | "localstorage";
  autosaveFilePath: string | null;
  autosaveError: string | null;
  runAutosaveNow: () => Promise<void>;
}

export interface ModalContextValue {
  cmdOpen: boolean;
  setCmdOpen: (open: boolean) => void;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  importMeetingOpen: boolean;
  setImportMeetingOpen: (open: boolean) => void;
  importJsonOpen: boolean;
  setImportJsonOpen: (open: boolean) => void;
  importJsonInitialPayload: JsonImportPayload | null;
  clearImportJsonInitialPayload: () => void;
  openImportJsonWithPayload: (payload?: JsonImportPayload | null) => void;
  importMeetingProjectId: string | null;
  importMeetingInitialText: string | null;
  setImportMeetingInitialText: (text: string | null) => void;
  openImportMeeting: (
    projectId?: string | null,
    initialText?: string | null
  ) => void;
  trashOpen: boolean;
  setTrashOpen: (open: boolean) => void;
  undoToast: UndoToastState | null;
  showUndoToast: (label: string, onUndo: () => Promise<void> | void) => void;
  dismissUndoToast: () => void;
  prepStakeholderId: string | null;
  openStakeholderPrep: (id: string) => void;
  closeStakeholderPrep: () => void;
}

export interface WorkspaceContextValue {
  refreshTick: number;
  triggerRefresh: () => void;
}

export type AppContextValue = ThemeContextValue &
  AutosaveContextValue &
  ModalContextValue &
  WorkspaceContextValue;

const ThemeContext = createContext<ThemeContextValue | null>(null);
const AutosaveContext = createContext<AutosaveContextValue | null>(null);
const ModalContext = createContext<ModalContextValue | null>(null);
const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const themePreference = useSyncExternalStore(
    subscribeTheme,
    getThemePreferenceSnapshot,
    () => "system" as ThemePreference
  );
  const theme = useSyncExternalStore(
    subscribeTheme,
    getResolvedThemeSnapshot,
    () => "dark" as const
  );

  // Synchronize resolved theme to the DOM class (external system side effect only)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // ignore
    }
    emitThemeChange();
  }, []);

  const cycleTheme = useCallback(() => {
    const order: ThemePreference[] = ["system", "light", "dark"];
    const current = getThemePreferenceSnapshot();
    const next = order[(order.indexOf(current) + 1) % order.length];
    setThemePreference(next);
  }, [setThemePreference]);

  const toggleTheme = useCallback(() => {
    setThemePreference(theme === "dark" ? "light" : "dark");
  }, [theme, setThemePreference]);

  // Workspace refresh counter
  const [refreshTick, setRefreshTick] = useState(0);
  const refreshTickRef = useRef(0);
  const lastSavedTickRef = useRef(-1);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((n) => {
      const next = n + 1;
      refreshTickRef.current = next;
      return next;
    });
  }, []);

  // Modals, drawers, and undo toast
  const [cmdOpen, setCmdOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [importMeetingOpen, setImportMeetingOpen] = useState(false);
  const [importJsonOpen, setImportJsonOpen] = useState(false);
  const [importJsonInitialPayload, setImportJsonInitialPayload] =
    useState<JsonImportPayload | null>(null);
  const [importMeetingProjectId, setImportMeetingProjectId] = useState<
    string | null
  >(null);
  const [importMeetingInitialText, setImportMeetingInitialText] = useState<
    string | null
  >(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [prepStakeholderId, setPrepStakeholderId] = useState<string | null>(
    null
  );
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const clearImportJsonInitialPayload = useCallback(() => {
    setImportJsonInitialPayload(null);
  }, []);

  const openImportJsonWithPayload = useCallback(
    (payload?: JsonImportPayload | null) => {
      setImportJsonInitialPayload(payload ?? null);
      setImportJsonOpen(true);
    },
    []
  );

  const openImportMeeting = useCallback(
    (projectId?: string | null, initialText?: string | null) => {
      setImportMeetingProjectId(projectId ?? null);
      setImportMeetingInitialText(initialText ?? null);
      setImportMeetingOpen(true);
    },
    []
  );

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  const showUndoToast = useCallback(
    (label: string, onUndo: () => Promise<void> | void) => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
      setUndoToast({
        id: String(Date.now()),
        label,
        onUndo,
      });
      undoTimerRef.current = setTimeout(() => {
        setUndoToast(null);
        undoTimerRef.current = null;
      }, 6500);
    },
    []
  );

  const openStakeholderPrep = useCallback((id: string) => {
    setPrepStakeholderId(id);
  }, []);

  const closeStakeholderPrep = useCallback(() => {
    setPrepStakeholderId(null);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "c"
      ) {
        e.preventDefault();
        setQuickCaptureOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Autosave state (dirty-tracked to avoid idle disk/HTTP/IDB thrashing every 30s)
  const autosaveEnabled = useSyncExternalStore(
    subscribeAutosavePref,
    isAutosaveEnabled,
    () => true
  );
  const [autosaveState, setAutosaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [lastAutosavedAt, setLastAutosavedAt] = useState<string | null>(null);
  const [autosaveCounts, setAutosaveCounts] =
    useState<BrowserAutosaveCounts | null>(null);
  const [autosaveStorage, setAutosaveStorage] = useState<
    "indexeddb" | "localstorage"
  >("indexeddb");
  const [autosaveFilePath, setAutosaveFilePath] = useState<string | null>(null);
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const savingInFlightRef = useRef(false);

  const toggleAutosave = useCallback(() => {
    setAutosaveEnabled(!isAutosaveEnabled());
    for (const listener of autosavePrefListeners) listener();
  }, []);

  const runAutosaveNow = useCallback(async () => {
    if (savingInFlightRef.current) return;
    savingInFlightRef.current = true;
    const tickBeingSaved = refreshTickRef.current;
    setAutosaveState("saving");
    setAutosaveError(null);
    try {
      const res = await fetch("/api/autosave", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.payload) {
        throw new Error(data?.error || "Auto-save failed");
      }
      const meta = await saveBrowserSnapshot(data.payload);
      lastSavedTickRef.current = tickBeingSaved;
      setLastAutosavedAt(data.status?.savedAt || meta.savedAt);
      setAutosaveCounts(data.status?.counts || meta.counts);
      setAutosaveStorage(meta.storage);
      if (data.status?.filePath) {
        setAutosaveFilePath(data.status.filePath);
      }
      setAutosaveState("saved");
    } catch (err) {
      setAutosaveState("error");
      setAutosaveError(
        err instanceof Error ? err.message : "Auto-save failed"
      );
    } finally {
      savingInFlightRef.current = false;
    }
  }, []);

  // Load initial autosave status asynchronously (no synchronous setState inside effect)
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    fetch("/api/autosave", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        const localMeta = getBrowserAutosaveMeta();
        if (d?.status?.filePath) {
          setAutosaveFilePath(d.status.filePath);
        }
        if (localMeta) {
          setLastAutosavedAt(localMeta.savedAt);
          setAutosaveCounts(localMeta.counts);
          setAutosaveStorage(localMeta.storage);
          setAutosaveState("saved");
        } else if (d?.status?.savedAt) {
          setLastAutosavedAt(d.status.savedAt);
          setAutosaveCounts(d.status.counts || null);
          setAutosaveState("saved");
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  // Periodic & lifecycle autosave — only fires when dirty (or initial boot snapshot)
  useEffect(() => {
    if (!autosaveEnabled) return;

    const initialTimer = window.setTimeout(() => {
      if (lastSavedTickRef.current < refreshTickRef.current) {
        void runAutosaveNow();
      }
    }, 2_000);

    const intervalId = window.setInterval(() => {
      if (lastSavedTickRef.current < refreshTickRef.current) {
        void runAutosaveNow();
      }
    }, AUTOSAVE_INTERVAL_MS);

    const flushBeacon = () => {
      if (isStaticMode()) return;
      if (
        lastSavedTickRef.current < refreshTickRef.current &&
        typeof navigator !== "undefined" &&
        navigator.sendBeacon
      ) {
        navigator.sendBeacon("/api/autosave");
        lastSavedTickRef.current = refreshTickRef.current;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushBeacon();
      }
    };

    window.addEventListener("pagehide", flushBeacon);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener("pagehide", flushBeacon);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [autosaveEnabled, runAutosaveNow]);

  // Debounced autosave right after workspace edits
  useEffect(() => {
    if (!autosaveEnabled || refreshTick === 0) return;
    const timer = window.setTimeout(() => {
      void runAutosaveNow();
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [autosaveEnabled, refreshTick, runAutosaveNow]);

  const themeValue = useMemo<ThemeContextValue>(
    () => ({
      theme,
      themePreference,
      cycleTheme,
      setThemePreference,
      toggleTheme,
    }),
    [theme, themePreference, cycleTheme, setThemePreference, toggleTheme]
  );

  const autosaveValue = useMemo<AutosaveContextValue>(
    () => ({
      autosaveEnabled,
      toggleAutosave,
      autosaveState,
      lastAutosavedAt,
      autosaveCounts,
      autosaveStorage,
      autosaveFilePath,
      autosaveError,
      runAutosaveNow,
    }),
    [
      autosaveEnabled,
      toggleAutosave,
      autosaveState,
      lastAutosavedAt,
      autosaveCounts,
      autosaveStorage,
      autosaveFilePath,
      autosaveError,
      runAutosaveNow,
    ]
  );

  const modalValue = useMemo<ModalContextValue>(
    () => ({
      cmdOpen,
      setCmdOpen,
      quickCaptureOpen,
      setQuickCaptureOpen,
      importMeetingOpen,
      setImportMeetingOpen,
      importJsonOpen,
      setImportJsonOpen,
      importJsonInitialPayload,
      clearImportJsonInitialPayload,
      openImportJsonWithPayload,
      importMeetingProjectId,
      importMeetingInitialText,
      setImportMeetingInitialText,
      openImportMeeting,
      trashOpen,
      setTrashOpen,
      undoToast,
      showUndoToast,
      dismissUndoToast,
      prepStakeholderId,
      openStakeholderPrep,
      closeStakeholderPrep,
    }),
    [
      cmdOpen,
      quickCaptureOpen,
      importMeetingOpen,
      importJsonOpen,
      importJsonInitialPayload,
      clearImportJsonInitialPayload,
      openImportJsonWithPayload,
      importMeetingProjectId,
      importMeetingInitialText,
      openImportMeeting,
      trashOpen,
      undoToast,
      showUndoToast,
      dismissUndoToast,
      prepStakeholderId,
      openStakeholderPrep,
      closeStakeholderPrep,
    ]
  );

  const workspaceValue = useMemo<WorkspaceContextValue>(
    () => ({ refreshTick, triggerRefresh }),
    [refreshTick, triggerRefresh]
  );

  return (
    <ThemeContext.Provider value={themeValue}>
      <WorkspaceContext.Provider value={workspaceValue}>
        <ModalContext.Provider value={modalValue}>
          <AutosaveContext.Provider value={autosaveValue}>
            {children}
          </AutosaveContext.Provider>
        </ModalContext.Provider>
      </WorkspaceContext.Provider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside AppProvider");
  return ctx;
}

export function useAutosave(): AutosaveContextValue {
  const ctx = useContext(AutosaveContext);
  if (!ctx) throw new Error("useAutosave must be used inside AppProvider");
  return ctx;
}

export function useModals(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error("useModals must be used inside AppProvider");
  return ctx;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside AppProvider");
  return ctx;
}

export function useApp(): AppContextValue {
  const theme = useTheme();
  const autosave = useAutosave();
  const modals = useModals();
  const workspace = useWorkspace();
  return useMemo(
    () => ({ ...theme, ...autosave, ...modals, ...workspace }),
    [theme, autosave, modals, workspace]
  );
}
