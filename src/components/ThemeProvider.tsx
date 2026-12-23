"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { JsonImportPayload } from "@/lib/db";
import {
  getBrowserAutosaveMeta,
  isAutosaveEnabled,
  saveBrowserSnapshot,
  setAutosaveEnabled,
  type BrowserAutosaveCounts,
} from "@/lib/autosave-client";

const AUTOSAVE_INTERVAL_MS = 30_000;
const AUTOSAVE_DEBOUNCE_MS = 2_000;

export type ThemePreference = "system" | "light" | "dark";

export interface UndoToastState {
  id: string;
  label: string;
  onUndo: () => Promise<void> | void;
}

interface AppContextValue {
  theme: "dark" | "light";
  themePreference: ThemePreference;
  cycleTheme: () => void;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
  cmdOpen: boolean;
  setCmdOpen: (open: boolean) => void;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  importMeetingOpen: boolean;
  setImportMeetingOpen: (open: boolean) => void;
  importJsonOpen: boolean;
  setImportJsonOpen: (open: boolean) => void;
  importJsonInitialPayload: JsonImportPayload | null;
  openImportJsonWithPayload: (payload?: JsonImportPayload | null) => void;
  importMeetingProjectId: string | null;
  importMeetingInitialText: string | null;
  setImportMeetingInitialText: (text: string | null) => void;
  openImportMeeting: (
    projectId?: string | null,
    initialText?: string | null
  ) => void;
  refreshTick: number;
  triggerRefresh: () => void;
  autosaveEnabled: boolean;
  toggleAutosave: () => void;
  autosaveState: "idle" | "saving" | "saved" | "error";
  lastAutosavedAt: string | null;
  autosaveCounts: BrowserAutosaveCounts | null;
  autosaveFilePath: string | null;
  autosaveError: string | null;
  runAutosaveNow: () => Promise<void>;
  trashOpen: boolean;
  setTrashOpen: (open: boolean) => void;
  undoToast: UndoToastState | null;
  showUndoToast: (label: string, onUndo: () => Promise<void> | void) => void;
  dismissUndoToast: () => void;
  prepStakeholderId: string | null;
  openStakeholderPrep: (id: string) => void;
  closeStakeholderPrep: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [themePreference, setThemePreferenceState] =
    useState<ThemePreference>("system");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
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
  const [refreshTick, setRefreshTick] = useState(0);
  const [trashOpen, setTrashOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [prepStakeholderId, setPrepStakeholderId] = useState<string | null>(
    null
  );
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [autosaveEnabled, setAutosaveEnabledState] = useState(true);
  const [autosaveState, setAutosaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [lastAutosavedAt, setLastAutosavedAt] = useState<string | null>(null);
  const [autosaveCounts, setAutosaveCounts] =
    useState<BrowserAutosaveCounts | null>(null);
  const [autosaveFilePath, setAutosaveFilePath] = useState<string | null>(null);
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const savingInFlightRef = useRef(false);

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

  const runAutosaveNow = useCallback(async () => {
    if (savingInFlightRef.current) return;
    savingInFlightRef.current = true;
    setAutosaveState("saving");
    setAutosaveError(null);
    try {
      const res = await fetch("/api/autosave", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.payload) {
        throw new Error(data?.error || "Auto-save failed");
      }
      const meta = await saveBrowserSnapshot(data.payload);
      setLastAutosavedAt(data.status?.savedAt || meta.savedAt);
      setAutosaveCounts(data.status?.counts || meta.counts);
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

  const toggleAutosave = useCallback(() => {
    setAutosaveEnabledState((prev) => {
      const next = !prev;
      setAutosaveEnabled(next);
      return next;
    });
  }, []);

  const applyResolvedTheme = useCallback((pref: ThemePreference) => {
    const prefersDark =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const resolved: "dark" | "light" =
      pref === "system" ? (prefersDark ? "dark" : "light") : pref;
    setTheme(resolved);
    document.documentElement.classList.toggle("dark", resolved === "dark");
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("waltz-theme");
    const initialPref: ThemePreference =
      saved === "light" || saved === "dark" || saved === "system"
        ? saved
        : "system";
    setThemePreferenceState(initialPref);
    applyResolvedTheme(initialPref);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      const current = localStorage.getItem("waltz-theme");
      if (!current || current === "system") {
        applyResolvedTheme("system");
      }
    };
    media.addEventListener("change", onSystemChange);

    setAutosaveEnabledState(isAutosaveEnabled());
    const localMeta = getBrowserAutosaveMeta();
    if (localMeta) {
      setLastAutosavedAt(localMeta.savedAt);
      setAutosaveCounts(localMeta.counts);
      setAutosaveState("saved");
    }

    fetch("/api/autosave")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.status?.filePath) {
          setAutosaveFilePath(d.status.filePath);
        }
        if (d?.status?.savedAt && !localMeta) {
          setLastAutosavedAt(d.status.savedAt);
          setAutosaveCounts(d.status.counts || null);
          setAutosaveState("saved");
        }
      })
      .catch(() => {});

    return () => {
      media.removeEventListener("change", onSystemChange);
    };
  }, [applyResolvedTheme]);

  useEffect(() => {
    if (!autosaveEnabled) return;

    const initialTimer = window.setTimeout(() => {
      void runAutosaveNow();
    }, 1_500);

    const intervalId = window.setInterval(() => {
      void runAutosaveNow();
    }, AUTOSAVE_INTERVAL_MS);

    const flushBeacon = () => {
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon("/api/autosave");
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

  useEffect(() => {
    if (!autosaveEnabled || refreshTick === 0) return;
    const timer = window.setTimeout(() => {
      void runAutosaveNow();
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [autosaveEnabled, refreshTick, runAutosaveNow]);

  const setThemePreference = useCallback(
    (pref: ThemePreference) => {
      setThemePreferenceState(pref);
      localStorage.setItem("waltz-theme", pref);
      applyResolvedTheme(pref);
    },
    [applyResolvedTheme]
  );

  const cycleTheme = useCallback(() => {
    setThemePreferenceState((prev) => {
      const order: ThemePreference[] = ["system", "light", "dark"];
      const next = order[(order.indexOf(prev) + 1) % order.length];
      localStorage.setItem("waltz-theme", next);
      applyResolvedTheme(next);
      return next;
    });
  }, [applyResolvedTheme]);

  const toggleTheme = useCallback(() => {
    setThemePreference(theme === "dark" ? "light" : "dark");
  }, [theme, setThemePreference]);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        setQuickCaptureOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        themePreference,
        cycleTheme,
        setThemePreference,
        toggleTheme,
        cmdOpen,
        setCmdOpen,
        quickCaptureOpen,
        setQuickCaptureOpen,
        importMeetingOpen,
        setImportMeetingOpen,
        importJsonOpen,
        setImportJsonOpen,
        importJsonInitialPayload,
        openImportJsonWithPayload,
        importMeetingProjectId,
        importMeetingInitialText,
        setImportMeetingInitialText,
        openImportMeeting,
        refreshTick,
        triggerRefresh,
        autosaveEnabled,
        toggleAutosave,
        autosaveState,
        lastAutosavedAt,
        autosaveCounts,
        autosaveFilePath,
        autosaveError,
        runAutosaveNow,
        trashOpen,
        setTrashOpen,
        undoToast,
        showUndoToast,
        dismissUndoToast,
        prepStakeholderId,
        openStakeholderPrep,
        closeStakeholderPrep,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
