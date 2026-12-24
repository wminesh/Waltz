"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useModals, useWorkspace } from "@/components/ThemeProvider";
import { WikiEditor } from "@/components/WikiEditor";
import { ProjectFilterSelect } from "@/components/ProjectFilterSelect";
import { matchesProjectFilter } from "@/lib/project-filter";
import type { Entity } from "@/lib/types";
import { CalendarDays, ClipboardPaste, Plus } from "lucide-react";

export default function MeetingsPage() {
  const { refreshTick, triggerRefresh } = useWorkspace();
  const { setImportMeetingOpen } = useModals();
  const router = useRouter();
  const [meetings, setMeetings] = useState<Entity[]>([]);
  const [projects, setProjects] = useState<Entity[]>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectId, setProjectId] = useState("");
  const [attendees, setAttendees] = useState("");
  const [summary, setSummary] = useState("");
  const [keyOutcomesText, setKeyOutcomesText] = useState("");
  const [blockersText, setBlockersText] = useState("");
  const [body, setBody] = useState("- [ ] ");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/entities?type=meeting", { signal: controller.signal }),
      fetch("/api/entities?type=project", { signal: controller.signal }),
    ])
      .then(async ([mRes, pRes]) => {
        if (controller.signal.aborted) return;
        if (mRes.ok) {
          const d = await mRes.json();
          setMeetings(d.entities || []);
        }
        if (pRes.ok) {
          const d = await pRes.json();
          setProjects(d.entities || []);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !projectId) return;
    const attendeeList = attendees
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const keyOutcomes = keyOutcomesText
      .split(/\r?\n/)
      .map((s) => s.replace(/^[-*]\s*/, "").trim())
      .filter(Boolean);
    const blockers = blockersText
      .split(/\r?\n/)
      .map((s) => s.replace(/^[-*]\s*/, "").trim())
      .filter(Boolean);

    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "meeting",
        title: title.trim(),
        body,
        meta: {
          date,
          projectId: projectId || undefined,
          attendees: attendeeList,
          summary: summary.trim() || undefined,
          keyOutcomes,
          blockers,
        },
      }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      setCreating(false);
      setTitle("");
      setSummary("");
      setKeyOutcomesText("");
      setBlockersText("");
      setBody("- [ ] ");
      triggerRefresh();
      router.push(`/entity/${entity.id}`);
    }
  };

  const visibleMeetings = meetings.filter((m) =>
    matchesProjectFilter(m.meta.projectId, projectFilter, projects)
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-end justify-between gap-4 border-b pb-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2.5">
            <CalendarDays className="w-5 h-5 text-[var(--status-success)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Meetings
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {visibleMeetings.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Paste Markdown notes (e.g. from Enterprise ChatGPT). Any{" "}
            <code className="px-1 py-0.5 rounded border bg-[var(--bg-inset)] font-mono text-[11px]">
              - [ ]
            </code>{" "}
            checkboxes auto-sync to your Tasks tracker.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportMeetingOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-[var(--status-success)]" />
            Import Report
          </button>
          <button
            type="button"
            onClick={() => setCreating((c) => !c)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Meeting
          </button>
        </div>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
        >
          <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            New Meeting Record
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                autoFocus
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Meeting title..."
                className="sm:col-span-2 rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
              />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                required
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              >
                <option value="" disabled>
                  Link to Project *
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <input
                value={attendees}
                onChange={(e) => setAttendees(e.target.value)}
                placeholder="Attendees (comma-separated, e.g. Sarah Chen, Marcus Rivera)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
            </div>
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={2}
              placeholder="Executive summary..."
              className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <textarea
                value={keyOutcomesText}
                onChange={(e) => setKeyOutcomesText(e.target.value)}
                rows={3}
                placeholder="Key Outcomes (one per line)..."
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <textarea
                value={blockersText}
                onChange={(e) => setBlockersText(e.target.value)}
                rows={3}
                placeholder="Blockers (one per line)..."
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
            </div>
            <WikiEditor
              value={body}
              onChange={setBody}
              rows={5}
              placeholder="Action items (- [ ] ...) and additional notes..."
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-3 py-1.5 text-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium shadow-[var(--shadow-sm)]"
              >
                Save Meeting
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex items-center justify-end">
        <ProjectFilterSelect
          projects={projects}
          value={projectFilter}
          onChange={setProjectFilter}
        />
      </div>

      <div className="space-y-2.5">
        {visibleMeetings.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-[var(--bg-card)]/50 p-8 text-center text-xs text-[var(--text-muted)]">
            No meetings match this filter.
          </div>
        ) : (
          visibleMeetings.map((m) => (
          <Link
            key={m.id}
            href={`/entity/${m.id}`}
            className="group block rounded-lg border bg-[var(--bg-card)] p-4 shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] transition-colors"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                {m.title}
              </h2>
              {m.meta.date && (
                <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                  {m.meta.date}
                </span>
              )}
            </div>
            {m.meta.attendees && m.meta.attendees.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap mb-2">
                {m.meta.attendees.map((a) => (
                  <span
                    key={a}
                    className="rounded border bg-[var(--bg-inset)] text-[var(--text-secondary)] px-1.5 py-0.5 text-[11px] font-medium"
                  >
                    {a}
                  </span>
                ))}
              </div>
            )}
            <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
              {m.body.replace(/[#*`]/g, "").slice(0, 180)}
            </p>
          </Link>
        ))
        )}
      </div>
    </div>
  );
}
