"use client";
import { entityHref } from "@/lib/static-mode";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useModals, useWorkspace } from "./ThemeProvider";
import { ProjectSelect } from "./ProjectSelect";
import type { DecisionStatus } from "@/lib/types";
import type { ImportPreview } from "@/lib/meeting-import";
import type {
  ParsedActionItem,
  ParsedDecisionItem,
} from "@/lib/meeting-report-parser";
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ClipboardPaste,
  GitCommitHorizontal,
  Sparkles,
  Users,
  X,
} from "lucide-react";

type EditableAction = ParsedActionItem & { include: boolean };
type EditableDecision = ParsedDecisionItem & { include: boolean };

export function ImportMeetingModal() {
  const {
    importMeetingOpen,
    setImportMeetingOpen,
    importMeetingProjectId,
    importMeetingInitialText,
    setImportMeetingInitialText,
  } = useModals();
  const { triggerRefresh } = useWorkspace();
  const router = useRouter();

  const [step, setStep] = useState<"paste" | "preview">("paste");
  const [rawText, setRawText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [projectId, setProjectId] = useState("");
  const [newProjectTitle, setNewProjectTitle] = useState("");
  const [updateExisting, setUpdateExisting] = useState(true);
  const [createStakeholders, setCreateStakeholders] = useState<Set<string>>(
    new Set()
  );
  const [decisions, setDecisions] = useState<EditableDecision[]>([]);
  const [actionItems, setActionItems] = useState<EditableAction[]>([]);
  const parseAbortRef = useRef<AbortController | null>(null);

  const closeModal = useCallback(() => {
    parseAbortRef.current?.abort();
    parseAbortRef.current = null;
    setImportMeetingOpen(false);
    setStep("paste");
    setRawText("");
    setPreview(null);
    setTitle("");
    setDate("");
    setProjectId("");
    setNewProjectTitle("");
    setError("");
    setLoading(false);
  }, [setImportMeetingOpen]);

  useEffect(() => {
    return () => {
      parseAbortRef.current?.abort();
      parseAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!importMeetingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [importMeetingOpen, closeModal]);

  const applyPreview = useCallback(
    (p: ImportPreview) => {
      setPreview(p);
      setTitle(p.report.title);
      setDate(p.report.date || new Date().toISOString().slice(0, 10));
      setProjectId(importMeetingProjectId || p.suggestedProjectId || "");
      setNewProjectTitle(p.report.subtitle || p.report.title);
      setUpdateExisting(Boolean(p.existingMeeting));
      setCreateStakeholders(
        new Set(p.stakeholders.filter((s) => s.isNew).map((s) => s.name))
      );
      setDecisions(p.report.decisions.map((d) => ({ ...d, include: true })));
      setActionItems(p.report.actionItems.map((a) => ({ ...a, include: true })));
      setStep("preview");
    },
    [importMeetingProjectId]
  );

  const runParse = useCallback(
    async (textToParse: string) => {
      if (!textToParse.trim()) return;
      parseAbortRef.current?.abort();
      const controller = new AbortController();
      parseAbortRef.current = controller;

      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/meetings/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "preview", text: textToParse }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setError(data.error || "Failed to parse meeting report");
          return;
        }
        applyPreview(data.preview as ImportPreview);
      } catch {
        if (!controller.signal.aborted) {
          setError("Network error while parsing report");
        }
      } finally {
        if (parseAbortRef.current === controller) {
          parseAbortRef.current = null;
          setLoading(false);
        }
      }
    },
    [applyPreview]
  );

  useEffect(() => {
    if (!importMeetingOpen || !importMeetingInitialText) return;
    const text = importMeetingInitialText;
    const timer = window.setTimeout(() => {
      setImportMeetingInitialText(null);
      setRawText(text);
      void runParse(text);
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    importMeetingOpen,
    importMeetingInitialText,
    setImportMeetingInitialText,
    runParse,
  ]);

  if (!importMeetingOpen) return null;

  const handleParse = () => void runParse(rawText);

  const handleCommit = async () => {
    if (!preview) return;
    if (!projectId) {
      setError("Please select a project or create a new project for this meeting.");
      return;
    }
    if (projectId === "__new__" && !newProjectTitle.trim()) {
      setError("Please enter a name for the new project.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/meetings/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "commit",
          text: rawText,
          title: title.trim() || preview.report.title,
          date,
          projectId:
            projectId && projectId !== "__new__" ? projectId : null,
          newProjectTitle:
            projectId === "__new__" ? newProjectTitle.trim() : null,
          updateMeetingId:
            updateExisting && preview.existingMeeting
              ? preview.existingMeeting.id
              : null,
          createStakeholders: Array.from(createStakeholders),
          decisions,
          actionItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to import meeting report");
        return;
      }
      triggerRefresh();
      closeModal();
      router.push(entityHref(data.result.meetingId));
    } catch {
      setError("Network error while saving imported report");
    } finally {
      setLoading(false);
    }
  };

  const toggleNewStakeholder = (name: string) => {
    setCreateStakeholders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[6vh] px-4 pb-6 overflow-y-auto"
      onClick={closeModal}
    >
      <div
        className="w-full max-w-3xl rounded-xl border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3 shrink-0">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-sm font-semibold">
              Import ChatGPT Meeting Report
            </span>
            <span className="rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 text-[10px] font-medium">
              {step === "paste" ? "Step 1: Paste" : "Step 2: Review & Confirm"}
            </span>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === "paste" ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Paste the full Executive Meeting Report generated by your
                ChatGPT plugin (plain text, RTF copy-paste, or Markdown). Waltz
                will extract the Meeting, Action Items, Decisions, and
                Stakeholders for review.
              </p>
              <textarea
                autoFocus
                rows={14}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste Executive Meeting Report text here..."
                className="w-full rounded-lg border bg-[var(--bg-app)] p-3 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          ) : (
            preview && (
              <div className="space-y-5">
                {/* Meeting Metadata */}
                <div className="rounded-lg border bg-[var(--bg-card)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 text-emerald-500" />
                      Meeting Details
                    </span>
                    {preview.report.duration && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Duration: {preview.report.duration}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Meeting Title
                      </label>
                      <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Link to Project <span className="text-rose-500">*</span>
                        {importMeetingProjectId &&
                        projectId === importMeetingProjectId ? (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400">
                            Current project
                          </span>
                        ) : (
                          preview.suggestedProjectId &&
                          projectId === preview.suggestedProjectId && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                              <Sparkles className="w-3 h-3" /> Auto-matched
                            </span>
                          )
                        )}
                      </label>
                      <ProjectSelect
                        value={projectId}
                        projects={preview.projects}
                        allowEmpty={false}
                        placeholder="Select a project..."
                        ariaLabel="Linked Project"
                        extraOptions={[
                          {
                            value: "__new__",
                            label: "+ Create New Project...",
                          },
                        ]}
                        onChange={setProjectId}
                        className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
                      />
                      {projectId === "__new__" && (
                        <input
                          value={newProjectTitle}
                          onChange={(e) => setNewProjectTitle(e.target.value)}
                          placeholder="New project name (created as in_progress / now)"
                          className="mt-2 w-full rounded-lg border border-indigo-500/40 bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
                        />
                      )}
                    </div>

                    {preview.existingMeeting && (
                      <label className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={updateExisting}
                          onChange={(e) => setUpdateExisting(e.target.checked)}
                          className="rounded accent-amber-500"
                        />
                        <span>
                          Update existing meeting{" "}
                          <strong>{preview.existingMeeting.title}</strong>
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Stakeholders */}
                <div className="rounded-lg border bg-[var(--bg-card)] p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-rose-500" />
                    Stakeholders ({preview.stakeholders.length})
                  </div>
                  {preview.stakeholders.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No participants or owners detected.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {preview.stakeholders.map((s) =>
                        s.isNew ? (
                          <label
                            key={s.name}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={createStakeholders.has(s.name)}
                              onChange={() => toggleNewStakeholder(s.name)}
                              className="rounded accent-emerald-600"
                            />
                            <span>{s.name}</span>
                            <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              + New
                            </span>
                          </label>
                        ) : (
                          <span
                            key={s.name}
                            className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-app)] px-2.5 py-1 text-xs"
                          >
                            <CheckCircle2 className="w-3 h-3 text-sky-500" />
                            <span>{s.name}</span>
                            <span className="text-[10px] text-[var(--text-muted)]">
                              Existing
                            </span>
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* Decisions */}
                <div className="rounded-lg border bg-[var(--bg-card)] p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                    <GitCommitHorizontal className="w-3.5 h-3.5 text-amber-500" />
                    Decisions ({decisions.filter((d) => d.include).length}/
                    {decisions.length})
                  </div>
                  {decisions.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No decisions found in Section 4.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {decisions.map((d, idx) => (
                        <div
                          key={d.id + idx}
                          className="flex items-start gap-2.5 rounded-lg border bg-[var(--bg-app)] p-2.5"
                        >
                          <input
                            type="checkbox"
                            checked={d.include}
                            onChange={(e) =>
                              setDecisions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, include: e.target.checked }
                                    : item
                                )
                              )
                            }
                            className="mt-1 rounded accent-amber-500"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <input
                              value={d.title}
                              onChange={(e) =>
                                setDecisions((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, title: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full bg-transparent text-xs font-medium focus:outline-none"
                            />
                            {d.dependenciesRisks && (
                              <p className="text-[11px] text-[var(--text-muted)]">
                                Dependencies/Risks: {d.dependenciesRisks}
                              </p>
                            )}
                          </div>
                          <select
                            value={d.mappedStatus}
                            onChange={(e) =>
                              setDecisions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        mappedStatus: e.target
                                          .value as DecisionStatus,
                                      }
                                    : item
                                )
                              )
                            }
                            className="rounded border bg-[var(--bg-card)] px-2 py-0.5 text-[11px]"
                          >
                            <option value="accepted">accepted</option>
                            <option value="proposed">proposed</option>
                            <option value="revisited">revisited</option>
                            <option value="superseded">superseded</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Action Items */}
                <div className="rounded-lg border bg-[var(--bg-card)] p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Action Items → Tasks (
                    {actionItems.filter((a) => a.include).length}/
                    {actionItems.length})
                  </div>
                  {actionItems.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No action items found in Section 2.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {actionItems.map((a, idx) => (
                        <div
                          key={a.id + idx}
                          className="flex items-start gap-2.5 rounded-lg border bg-[var(--bg-app)] p-2.5"
                        >
                          <input
                            type="checkbox"
                            checked={a.include}
                            onChange={(e) =>
                              setActionItems((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, include: e.target.checked }
                                    : item
                                )
                              )
                            }
                            className="mt-1 rounded accent-emerald-600"
                          />
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                                {a.id}
                              </span>
                              <input
                                value={a.title}
                                onChange={(e) =>
                                  setActionItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, title: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full bg-transparent text-xs font-medium focus:outline-none"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                              <label className="flex items-center gap-1">
                                Owner:
                                <input
                                  value={a.owner}
                                  onChange={(e) =>
                                    setActionItems((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, owner: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  placeholder="Unassigned"
                                  className="rounded border bg-[var(--bg-card)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)] w-32"
                                />
                              </label>
                              <label className="flex items-center gap-1">
                                Due:
                                <input
                                  type="date"
                                  value={a.dueDate}
                                  onChange={(e) =>
                                    setActionItems((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, dueDate: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  className="rounded border bg-[var(--bg-card)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                                />
                              </label>
                              <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={a.done}
                                  onChange={(e) =>
                                    setActionItems((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, done: e.target.checked }
                                          : item
                                      )
                                    )
                                  }
                                  className="rounded accent-emerald-600"
                                />
                                Done
                              </label>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t px-4 py-3 shrink-0 bg-[var(--bg-card)]">
          {step === "preview" ? (
            <button
              type="button"
              onClick={() => setStep("paste")}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Paste
            </button>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">
              Supports ChatGPT Markdown &amp; plain-text/RTF tables
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-lg px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            {step === "paste" ? (
              <button
                type="button"
                disabled={!rawText.trim() || loading}
                onClick={handleParse}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-1.5 text-xs font-medium text-white"
              >
                {loading ? "Parsing..." : "Parse & Preview"}
              </button>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={handleCommit}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-1.5 text-xs font-medium text-white"
              >
                {loading ? "Importing..." : "Import & Update Waltz"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
