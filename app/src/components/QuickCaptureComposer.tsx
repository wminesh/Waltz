"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useModals, useWorkspace } from "./ThemeProvider";
import { WikiEditor } from "./WikiEditor";
import { ProjectSelect } from "./ProjectSelect";
import {
  normalizeFlexibleJsonPayload,
  tryParseFlexibleJson,
} from "@/lib/json-normalizer";
import type { Entity } from "@/lib/types";
import {
  CalendarDays,
  ClipboardPaste,
  FileJson,
  Inbox,
  Send,
  Upload,
} from "lucide-react";

export type CaptureMode = "capture" | "meeting" | "json";

interface QuickCaptureComposerProps {
  /** Projects list if already loaded by parent; otherwise fetched automatically. */
  projects?: Entity[];
  /** Source metadata recorded on inbox captures (e.g. "quick-capture-modal" or "inbox"). */
  source?: string;
  /** Default editor rows per mode. */
  captureRows?: number;
  meetingRows?: number;
  /** Optional cancel handler (renders a Cancel button when provided, e.g. in modal). */
  onCancel?: () => void;
  /** Called after a successful save (before navigation for meetings). */
  onSaved?: () => void;
  /** Layout variant: "panel" renders a two-zone instrument header strip. */
  variant?: "inline" | "panel";
}

export function QuickCaptureComposer({
  projects: externalProjects,
  source = "quick-capture",
  captureRows = 5,
  meetingRows = 8,
  onCancel,
  onSaved,
  variant = "inline",
}: QuickCaptureComposerProps) {
  const { openImportMeeting, openImportJsonWithPayload } = useModals();
  const { triggerRefresh, refreshTick } = useWorkspace();

  const [mode, setMode] = useState<CaptureMode>("capture");
  const [body, setBody] = useState("");
  const [projectId, setProjectId] = useState("");
  const [fetchedProjects, setFetchedProjects] = useState<Entity[]>([]);
  const [saving, setSaving] = useState(false);
  const [jsonError, setJsonError] = useState("");
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (externalProjects) return;
    const controller = new AbortController();
    fetch("/api/entities?type=project", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!controller.signal.aborted && d?.entities) {
          setFetchedProjects(d.entities);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [externalProjects, refreshTick]);

  const projects = externalProjects ?? fetchedProjects;
  const detectedJson = useMemo(
    () => (mode === "capture" ? tryParseFlexibleJson(body) : null),
    [mode, body]
  );

  const resetForm = () => {
    setBody("");
    setProjectId("");
    setJsonError("");
    setFileError("");
  };

  const handleFileLoad = async (file: File) => {
    setFileError("");
    const lowerName = file.name.toLowerCase();
    const isJson = lowerName.endsWith(".json");
    const isMarkdownOrText =
      lowerName.endsWith(".md") ||
      lowerName.endsWith(".markdown") ||
      lowerName.endsWith(".txt") ||
      file.type.startsWith("text/");

    if (mode === "json" && !isJson && !isMarkdownOrText) {
      setFileError("Please select a .json file.");
      return;
    }
    if (mode !== "json" && !isMarkdownOrText) {
      setFileError("Please select a Markdown (.md) or text (.txt) file.");
      return;
    }

    try {
      const text = await file.text();
      if (!text.trim()) {
        setFileError(`"${file.name}" is empty.`);
        return;
      }
      if (mode === "meeting") {
        const selectedProj = projectId || null;
        resetForm();
        onSaved?.();
        openImportMeeting(selectedProj, text);
        return;
      }
      setBody(text);
      if (mode === "json") setJsonError("");
    } catch {
      setFileError(`Could not read "${file.name}".`);
    }
  };

  const handleImportJsonText = () => {
    if (!body.trim()) return;
    setJsonError("");
    try {
      const parsed = JSON.parse(body);
      const normalized = normalizeFlexibleJsonPayload(parsed);
      resetForm();
      onSaved?.();
      openImportJsonWithPayload(normalized);
    } catch (err) {
      setJsonError(
        err instanceof Error
          ? err.message
          : "Invalid JSON. Check syntax and structure."
      );
    }
  };

  const handleParseAsReport = () => {
    if (!body.trim()) return;
    const text = body;
    const selectedProj = projectId || null;
    resetForm();
    onSaved?.();
    openImportMeeting(selectedProj, text);
  };

  const handleSubmit = async () => {
    if (!body.trim()) return;
    if (mode === "meeting") {
      handleParseAsReport();
      return;
    }
    if (mode === "json") {
      handleImportJsonText();
      return;
    }

    setSaving(true);
    try {
      const derivedTitle =
        body
          .trim()
          .split(/\r?\n/)[0]
          .replace(/^#+\s*/, "")
          .slice(0, 72) || "Quick Capture";

      const res = await fetch("/api/entities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "capture",
          title: derivedTitle,
          body,
          status: "unprocessed",
          meta: { source },
        }),
      });
      if (res.ok) {
        resetForm();
        onSaved?.();
        triggerRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const isPanel = variant === "panel";

  const headerControls = (
    <div
      className={
        isPanel
          ? "flex items-center justify-between gap-2 flex-wrap border-b bg-[var(--bg-inset)] px-4 py-2 rounded-t-lg"
          : "flex items-center justify-between gap-2 flex-wrap"
      }
    >
      <div className="inline-flex rounded-md border bg-[var(--bg-card)] p-0.5 text-xs gap-0.5">
        <button
          type="button"
          aria-pressed={mode === "capture"}
          onClick={() => setMode("capture")}
          className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 font-medium transition-colors ${
            mode === "capture"
              ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--shadow-sm)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Inbox className="w-3.5 h-3.5" />
          Inbox Note
        </button>
        <button
          type="button"
          aria-pressed={mode === "meeting"}
          onClick={() => setMode("meeting")}
          className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 font-medium transition-colors ${
            mode === "meeting"
              ? "bg-emerald-700 text-white shadow-[var(--shadow-sm)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <CalendarDays
            className={`w-3.5 h-3.5 ${
              mode === "meeting" ? "text-white" : "text-[var(--status-success)]"
            }`}
          />
          Meeting Notes
        </button>
        <button
          type="button"
          aria-pressed={mode === "json"}
          onClick={() => {
            setMode("json");
            setJsonError("");
          }}
          className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 font-medium transition-colors ${
            mode === "json"
              ? "bg-violet-700 text-white shadow-[var(--shadow-sm)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <FileJson
            className={`w-3.5 h-3.5 ${
              mode === "json" ? "text-white" : "text-violet-500"
            }`}
          />
          Structured JSON
        </button>
      </div>

      <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
        <kbd className="rounded border bg-[var(--bg-card)] px-1 py-0.5 font-mono text-[10px]">
          [[
        </kbd>
        <span>link</span>
        <span className="text-[var(--border-strong)]">·</span>
        <kbd className="rounded border bg-[var(--bg-card)] px-1 py-0.5 font-mono text-[10px]">
          #
        </kbd>
        <span>tag</span>
        <span className="text-[var(--border-strong)]">·</span>
        <kbd className="rounded border bg-[var(--bg-card)] px-1 py-0.5 font-mono text-[10px]">
          - [ ]
        </kbd>
        <span>task</span>
      </div>
    </div>
  );

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          if (!isDragging) setIsDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        setIsDragging(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          e.preventDefault();
          void handleFileLoad(file);
        }
      }}
      className={`${
        isPanel
          ? "rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)]"
          : "space-y-3"
      } ${isDragging ? "ring-2 ring-emerald-500 border-emerald-500" : ""}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={
          mode === "json"
            ? ".json,application/json,text/plain"
            : ".md,.markdown,.txt,text/markdown,text/plain"
        }
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleFileLoad(file);
        }}
        className="hidden"
      />
      {headerControls}

      <div className={isPanel ? "p-4 space-y-3" : "space-y-3"}>
        {mode === "meeting" && (
          <div className="flex items-center gap-2 flex-wrap">
            <ProjectSelect
              value={projectId}
              projects={projects}
              emptyOptionLabel="Auto-detect or link Project (optional)"
              placeholder="Auto-detect or link Project (optional)"
              ariaLabel="Meeting project"
              onChange={setProjectId}
              className="flex-1 min-w-[200px] rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--status-success)]" />
              Import .md File
            </button>
          </div>
        )}
        {fileError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            {fileError}
          </p>
        )}

        {mode === "json" ? (
          <div className="space-y-2">
            <textarea
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (jsonError) setJsonError("");
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleImportJsonText();
                }
              }}
              rows={meetingRows}
              placeholder={`Paste structured JSON, e.g.:\n{\n  "stakeholders": [{ "name": "Alex Kim", "role": "PM", "email": "alex@co.com" }],\n  "projects": [{ "title": "Q2 Onboarding", "horizon": "now", "status": "planned" }],\n  "tasks": [{ "title": "Draft launch plan", "owner": "Alex Kim", "priority": "high" }]\n}`}
              className="w-full rounded-md border bg-[var(--bg-card)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-soft)] font-mono"
            />
            {jsonError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {jsonError}
              </p>
            )}
          </div>
        ) : (
          <WikiEditor
            value={body}
            onChange={setBody}
            rows={mode === "meeting" ? meetingRows : captureRows}
            onSubmitShortcut={handleSubmit}
            placeholder={
              mode === "meeting"
                ? "Paste meeting notes or ChatGPT report to parse into Summary, Outcomes, Blockers, Tasks, Decisions & Stakeholders..."
                : "Dump context, meeting snippet, or idea... Type [[ to link or create entities, # for tags, - [ ] for action items"
            }
          />
        )}

        {detectedJson && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs">
            <span className="text-violet-700 dark:text-violet-300">
              Structured JSON detected ({detectedJson.entities.length} entities
              {detectedJson.tasks?.length
                ? `, ${detectedJson.tasks.length} tasks`
                : ""}
              ) — preview &amp; import instead of saving as a raw note?
            </span>
            <button
              type="button"
              onClick={handleImportJsonText}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 hover:bg-violet-500 px-2.5 py-1 text-[11px] font-medium text-white shrink-0"
            >
              <FileJson className="w-3 h-3" />
              Preview &amp; Import
            </button>
          </div>
        )}

        <div className="flex items-center justify-between pt-0.5">
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <kbd className="rounded border bg-[var(--bg-inset)] px-1 py-0.5 font-mono text-[10px]">
              ⌘↵
            </kbd>
            <span>
              {mode === "meeting"
                ? "to parse & import"
                : mode === "json"
                  ? "to preview & import JSON"
                  : "to save to inbox"}
            </span>
          </span>
          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-3 py-1.5 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={saving || !body.trim()}
              onClick={handleSubmit}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md disabled:opacity-45 text-white text-xs font-medium transition-colors shadow-[var(--shadow-sm)] ${
                mode === "meeting"
                  ? "bg-emerald-700 hover:bg-emerald-600"
                  : mode === "json"
                    ? "bg-violet-700 hover:bg-violet-600"
                    : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              {mode === "meeting" ? (
                <>
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Parse &amp; Import</span>
                </>
              ) : mode === "json" ? (
                <>
                  <FileJson className="w-3.5 h-3.5" />
                  <span>Preview &amp; Import</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : "Save to Inbox"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
