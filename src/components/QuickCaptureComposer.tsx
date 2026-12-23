"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "./ThemeProvider";
import { WikiEditor } from "./WikiEditor";
import type { Entity } from "@/lib/types";
import { CalendarDays, ClipboardPaste, Inbox, Send } from "lucide-react";

export type CaptureMode = "capture" | "meeting";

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
  const { openImportMeeting, triggerRefresh, refreshTick } = useApp();

  const [mode, setMode] = useState<CaptureMode>("capture");
  const [body, setBody] = useState("");
  const [projectId, setProjectId] = useState("");
  const [fetchedProjects, setFetchedProjects] = useState<Entity[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (externalProjects) return;
    fetch("/api/entities?type=project")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.entities) setFetchedProjects(d.entities);
      })
      .catch(() => {});
  }, [externalProjects, refreshTick]);

  const projects = externalProjects ?? fetchedProjects;

  const resetForm = () => {
    setBody("");
    setProjectId("");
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
    <div className={isPanel ? "rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)]" : "space-y-3"}>
      {headerControls}

      <div className={isPanel ? "p-4 space-y-3" : "space-y-3"}>
        {mode === "meeting" && (
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Auto-detect or link Project (optional)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        )}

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

        <div className="flex items-center justify-between pt-0.5">
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <kbd className="rounded border bg-[var(--bg-inset)] px-1 py-0.5 font-mono text-[10px]">
              ⌘↵
            </kbd>
            <span>
              {mode === "meeting" ? "to parse & import" : "to save to inbox"}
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
                  : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              {mode === "meeting" ? (
                <>
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Parse &amp; Import</span>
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
