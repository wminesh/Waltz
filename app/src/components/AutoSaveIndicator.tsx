"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAutosave, useModals } from "./ThemeProvider";
import { loadBrowserSnapshot } from "@/lib/autosave-client";
import { downloadStaticExport } from "@/lib/static-api";
import { isStaticMode } from "@/lib/static-mode";
import {
  Check,
  Download,
  HardDrive,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
} from "lucide-react";

function formatRelativeTime(iso: string | null, nowMs: number | null): string {
  if (!iso) return "Not saved yet";
  if (nowMs === null) return "Saved";
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function AutoSaveIndicator() {
  const {
    autosaveEnabled,
    toggleAutosave,
    autosaveState,
    lastAutosavedAt,
    autosaveCounts,
    autosaveStorage,
    autosaveFilePath,
    autosaveError,
    runAutosaveNow,
  } = useAutosave();
  const { openImportJsonWithPayload } = useModals();

  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const initTimer = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 10_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const browserSnap = await loadBrowserSnapshot();
      if (browserSnap?.payload) {
        setOpen(false);
        openImportJsonWithPayload(browserSnap.payload);
        return;
      }
      const res = await fetch("/api/autosave?payload=1");
      if (res.ok) {
        const data = await res.json();
        if (data?.payload) {
          setOpen(false);
          openImportJsonWithPayload(data.payload);
          return;
        }
      }
      setOpen(false);
      openImportJsonWithPayload(null);
    } finally {
      setRestoring(false);
    }
  };

  const statusDot = !autosaveEnabled
    ? "bg-zinc-400"
    : autosaveState === "error"
      ? "bg-rose-500"
      : autosaveState === "saving"
        ? "bg-amber-500 animate-pulse"
        : "bg-emerald-500";

  const label = !autosaveEnabled
    ? "Auto-save paused"
    : autosaveState === "saving"
      ? "Saving JSON..."
      : autosaveState === "error"
        ? "Auto-save error"
        : lastAutosavedAt
          ? `Saved ${formatRelativeTime(lastAutosavedAt, nowMs)}`
          : "Auto-save ready";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Local JSON auto-save status & recovery"
        className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition-colors tabular-nums"
      >
        {autosaveState === "saving" ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--status-warning)]" />
        ) : (
          <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
        )}
        <span className="hidden sm:inline">{label}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg border bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] p-3.5 z-50 space-y-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Local JSON Auto-Save
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Saves automatically on edits and when closing the tab.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleAutosave}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                autosaveEnabled
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                  : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
              }`}
            >
              {autosaveEnabled ? (
                <>
                  <Pause className="w-3 h-3" /> Pause
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" /> Resume
                </>
              )}
            </button>
          </div>

          <div className="rounded-md border bg-[var(--bg-inset)] p-2.5 space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Last snapshot</span>
              <span className="font-medium text-[var(--text-primary)] flex items-center gap-1">
                {autosaveState === "saved" && (
                  <Check className="w-3 h-3 text-emerald-500" />
                )}
                {lastAutosavedAt
                  ? new Date(lastAutosavedAt).toLocaleTimeString()
                  : "None yet"}
              </span>
            </div>
            {autosaveCounts && (
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Backed up</span>
                <span className="text-[var(--text-secondary)]">
                  {autosaveCounts.entities} entities · {autosaveCounts.tasks}{" "}
                  tasks
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Browser copy</span>
              <span className="text-[var(--text-secondary)]">
                {autosaveStorage === "localstorage"
                  ? "localStorage (fallback)"
                  : "IndexedDB"}
              </span>
            </div>
            {autosaveFilePath && (
              <div className="pt-1 border-t border-[var(--border)]">
                <div className="text-[10px] text-[var(--text-muted)]">
                  Local disk file
                </div>
                <div
                  className="text-[10px] font-mono text-[var(--text-secondary)] truncate"
                  title={autosaveFilePath}
                >
                  {autosaveFilePath}
                </div>
              </div>
            )}
          </div>

          {autosaveError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-500">
              {autosaveError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={autosaveState === "saving"}
              onClick={() => void runAutosaveNow()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 font-medium text-[var(--text-primary)] disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  autosaveState === "saving" ? "animate-spin" : ""
                }`}
              />
              Save Now
            </button>
            <a
              href="/api/autosave?download=1"
              download="waltz-latest-autosave.json"
              onClick={(e) => {
                if (isStaticMode()) {
                  e.preventDefault();
                  void downloadStaticExport("autosave");
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 font-medium text-[var(--text-primary)]"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          </div>

          <button
            type="button"
            disabled={restoring}
            onClick={() => void handleRestore()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 font-medium text-[var(--accent-fg)] transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {restoring ? "Loading snapshot..." : "Restore from Auto-Save"}
          </button>
        </div>
      )}
    </div>
  );
}
