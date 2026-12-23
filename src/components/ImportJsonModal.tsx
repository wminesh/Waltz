"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useModals, useWorkspace } from "./ThemeProvider";
import { ModalShell } from "./ModalShell";
import type { JsonImportPayload } from "@/lib/db";
import { normalizeFlexibleJsonPayload } from "@/lib/json-normalizer";
import type {
  ImportEntityResolution,
  ImportPreviewResult,
} from "@/lib/types";
import {
  getBrowserAutosaveMeta,
  loadBrowserSnapshot,
} from "@/lib/autosave-client";
import {
  AlertCircle,
  CheckCircle2,
  FileJson,
  HardDrive,
  Upload,
} from "lucide-react";

export function ImportJsonModal() {
  const {
    importJsonOpen,
    setImportJsonOpen,
    importJsonInitialPayload,
    clearImportJsonInitialPayload,
  } = useModals();
  const { triggerRefresh } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [fileName, setFileName] = useState("");
  const [payload, setPayload] = useState<JsonImportPayload | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [previewPayloadRef, setPreviewPayloadRef] =
    useState<JsonImportPayload | null>(null);
  const [resolutions, setResolutions] = useState<
    Record<string, ImportEntityResolution>
  >({});
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  const activePayload = payload ?? importJsonInitialPayload;
  const previewLoading = Boolean(
    importJsonOpen && activePayload && previewPayloadRef !== activePayload
  );

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!importJsonOpen || !activePayload) {
      return;
    }
    const controller = new AbortController();
    fetch("/api/import/json/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: activePayload }),
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (controller.signal.aborted) return;
        if (d?.preview) {
          const p = d.preview as ImportPreviewResult;
          setPreview(p);
          const defaults: Record<string, ImportEntityResolution> = {};
          for (const e of p.entities) {
            defaults[e.incomingId] = e.defaultResolution;
          }
          setResolutions(defaults);
        }
        setPreviewPayloadRef(activePayload);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPreviewPayloadRef(activePayload);
        }
      });
    return () => controller.abort();
  }, [importJsonOpen, activePayload]);

  const resetAndClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setFileName("");
    setPayload(null);
    setMode("merge");
    setPreview(null);
    setPreviewPayloadRef(null);
    setResolutions({});
    setError("");
    setDoneMsg("");
    setImporting(false);
    clearImportJsonInitialPayload();
    setImportJsonOpen(false);
  }, [clearImportJsonInitialPayload, setImportJsonOpen]);

  if (!importJsonOpen) return null;

  const autosaveMeta = getBrowserAutosaveMeta();
  const activeFileName =
    fileName || (importJsonInitialPayload ? "Local Auto-Save Snapshot" : "");

  const handleLoadAutosave = async () => {
    setError("");
    setDoneMsg("");
    const snap = await loadBrowserSnapshot();
    if (snap?.payload) {
      setPayload(snap.payload);
      setFileName("Local Auto-Save Snapshot");
      return;
    }
    try {
      const res = await fetch("/api/autosave?payload=1");
      const data = await res.json();
      if (res.ok && data?.payload) {
        setPayload(data.payload);
        setFileName("Local Disk Auto-Save (waltz-latest.json)");
        return;
      }
    } catch {
      // ignore
    }
    setError("No local auto-save snapshot found.");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    setDoneMsg("");
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file after editing still triggers onChange
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const normalized = normalizeFlexibleJsonPayload(parsed);
      setFileName(file.name);
      setPayload(normalized);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not parse JSON file."
      );
      setPayload(null);
    }
  };

  const handleImport = async () => {
    if (!activePayload) return;
    setImporting(true);
    setError("");
    try {
      const res = await fetch("/api/import/json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: activePayload,
          mode,
          resolutions: mode === "merge" ? resolutions : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Import failed.");
        return;
      }
      triggerRefresh();
      setDoneMsg(
        `Imported ${data.entitiesImported} entities and ${data.tasksImported} tasks (${data.mode}).`
      );
      closeTimerRef.current = setTimeout(() => {
        resetAndClose();
      }, 900);
    } catch {
      setError("Network error while importing JSON.");
    } finally {
      setImporting(false);
    }
  };

  const matchedItems =
    preview?.entities.filter((e) => e.matchStatus !== "new") || [];

  return (
    <ModalShell
      onClose={resetAndClose}
      maxWidthClass="max-w-xl"
      title={
        <>
          <FileJson className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span>Import JSON Backup</span>
        </>
      }
    >
      <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
        {autosaveMeta && !activePayload && (
          <button
            type="button"
            onClick={() => void handleLoadAutosave()}
            className="w-full flex items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-left hover:bg-indigo-500/15 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <HardDrive className="w-4 h-4 text-indigo-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Restore from Local Auto-Save
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  Saved {new Date(autosaveMeta.savedAt).toLocaleString()} ·{" "}
                  {autosaveMeta.counts.entities} entities
                </div>
              </div>
            </div>
            <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300 shrink-0">
              Load
            </span>
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-[var(--bg-card)] px-4 py-5 text-center hover:border-violet-500/50 hover:bg-[var(--bg-hover)]/40 transition-colors"
        >
          <Upload className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          <span className="text-xs font-medium text-[var(--text-primary)]">
            {activeFileName
              ? activeFileName
              : "Choose exported Waltz .json file"}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">
            Supports Waltz backups, grouped JSON, or ChatGPT export prompt
          </span>
        </button>

        {activePayload && (
          <div className="rounded-lg border bg-[var(--bg-card)] p-3 space-y-3 text-xs">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span>
                <strong className="text-[var(--text-primary)]">
                  {activePayload.entities.length}
                </strong>{" "}
                entities ·{" "}
                <strong className="text-[var(--text-primary)]">
                  {activePayload.tasks?.length || 0}
                </strong>{" "}
                tasks
              </span>
              {activePayload.exported_at && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Exported{" "}
                  {new Date(activePayload.exported_at).toLocaleDateString()}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("merge")}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  mode === "merge"
                    ? "border-violet-500 bg-violet-500/10 text-[var(--text-primary)]"
                    : "bg-[var(--bg-app)] text-[var(--text-secondary)]"
                }`}
              >
                <div className="font-medium">Merge &amp; Deduplicate</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                  Match by ID or Type + Title with per-item controls
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("replace")}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  mode === "replace"
                    ? "border-rose-500 bg-rose-500/10 text-[var(--text-primary)]"
                    : "bg-[var(--bg-app)] text-[var(--text-secondary)]"
                }`}
              >
                <div className="font-medium">Replace Workspace</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                  Clear current data and restore exact JSON snapshot
                </div>
              </button>
            </div>

            {mode === "merge" && (
              <div className="border-t pt-3 space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Import Diff Preview
                </div>
                {previewLoading ? (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Analyzing entities for duplicates...
                  </div>
                ) : preview ? (
                  <>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
                        {preview.counts.newEntities} new
                      </span>
                      <span className="rounded bg-indigo-500/10 px-2 py-0.5 text-indigo-600 dark:text-indigo-400 font-medium">
                        {preview.counts.updateIdEntities} ID match
                      </span>
                      <span className="rounded bg-amber-500/10 px-2 py-0.5 text-amber-600 dark:text-amber-400 font-medium">
                        {preview.counts.duplicateTitleEntities} title duplicate
                      </span>
                      <span className="rounded bg-[var(--bg-inset)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {preview.counts.newTasks} new /{" "}
                        {preview.counts.updateTasks} update tasks
                      </span>
                    </div>

                    {matchedItems.length > 0 && (
                      <div className="max-h-44 overflow-y-auto divide-y rounded-md border bg-[var(--bg-app)]">
                        {matchedItems.map((item) => (
                          <div
                            key={item.incomingId}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {item.title}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {item.type} ·{" "}
                                {item.matchStatus === "update_id"
                                  ? "Matches existing ID"
                                  : `Matches existing "${item.matchedEntityTitle}"`}
                              </div>
                            </div>
                            <select
                              value={resolutions[item.incomingId] || "merge"}
                              onChange={(e) =>
                                setResolutions((prev) => ({
                                  ...prev,
                                  [item.incomingId]: e.target
                                    .value as ImportEntityResolution,
                                }))
                              }
                              className="rounded border bg-[var(--bg-card)] px-2 py-1 text-[11px] shrink-0"
                            >
                              <option value="merge">Update existing</option>
                              <option value="skip">Skip</option>
                              <option value="copy">Create copy</option>
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {doneMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{doneMsg}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={resetAndClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!activePayload || importing}
            onClick={handleImport}
            className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium transition-colors"
          >
            {importing ? "Importing..." : "Import JSON"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
