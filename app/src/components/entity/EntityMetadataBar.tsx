"use client";

import React, { useState } from "react";
import Link from "next/link";
import { QuarterSelect } from "../QuarterSelect";
import { ProjectSelect } from "../ProjectSelect";
import { AssigneeSelect } from "../AssigneeSelect";
import {
  buildTeamsChatUrl,
  findStakeholderByName,
  resolveStakeholderTeamsInput,
} from "@/lib/teams";
import type { Entity, EntityMeta, ProjectHorizon } from "@/lib/types";
import { Check, Edit3, MessageSquare, Plus, X } from "lucide-react";

interface EntityMetadataBarProps {
  entity: Entity;
  editing: boolean;
  saving: boolean;
  status: string;
  horizon: ProjectHorizon;
  quarter: string;
  meta: EntityMeta;
  projects: Entity[];
  allEntities: Entity[];
  parentProject: Entity | null;
  onChangeStatus: (val: string) => void;
  onChangeHorizon: (val: ProjectHorizon) => void;
  onChangeQuarter: (val: string) => void;
  onChangeMeta: React.Dispatch<React.SetStateAction<EntityMeta>>;
  onQuickSave: (patch: Record<string, unknown>) => Promise<void>;
  onPatchMetaRaw: (patch: Record<string, unknown>) => Promise<void>;
}

export function EntityMetadataBar({
  entity,
  editing,
  saving,
  status,
  horizon,
  quarter,
  meta,
  projects,
  allEntities,
  parentProject,
  onChangeStatus,
  onChangeHorizon,
  onChangeQuarter,
  onChangeMeta,
  onQuickSave,
  onPatchMetaRaw,
}: EntityMetadataBarProps) {
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");

  if (entity.type === "project") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t text-xs">
        <div>
          <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
            Status
          </label>
          <select
            value={status}
            onChange={(e) => {
              onChangeStatus(e.target.value);
              if (!editing) void onQuickSave({ status: e.target.value });
            }}
            className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
          >
            <option value="idea">Idea</option>
            <option value="planned">Planned</option>
            <option value="in_progress">In Progress</option>
            <option value="blocked">Blocked</option>
            <option value="shipped">Shipped</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
            Horizon
          </label>
          <select
            value={horizon}
            onChange={(e) => {
              const val = e.target.value as ProjectHorizon;
              onChangeHorizon(val);
              if (!editing) void onQuickSave({ horizon: val });
            }}
            className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
          >
            <option value="now">Now</option>
            <option value="next">Next</option>
            <option value="later">Later</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
            Quarter
          </label>
          <QuarterSelect
            value={quarter || "unscheduled"}
            onChange={(nextQuarter) => {
              onChangeQuarter(nextQuarter);
              if (!editing) void onQuickSave({ quarter: nextQuarter });
            }}
            className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
            Summary
          </label>
          {editing ? (
            <input
              value={meta.summary || ""}
              onChange={(e) =>
                onChangeMeta((m) => ({ ...m, summary: e.target.value }))
              }
              className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
            />
          ) : (
            <p className="text-[var(--text-secondary)] pt-1">
              {entity.meta.summary || "—"}
            </p>
          )}
        </div>
        {(editing || parentProject) && (
          <div className="sm:col-span-4 pt-2 border-t flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase text-[var(--text-muted)]">
              Parent Project:
            </span>
            {editing ? (
              <select
                value={meta.parentProjectId || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  onChangeMeta((m) => ({
                    ...m,
                    // Use explicit null sentinel on save when clearing
                    parentProjectId: val || (null as unknown as undefined),
                  }));
                }}
                className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1 text-xs"
              >
                <option value="">None (top-level project)</option>
                {projects
                  .filter((p) => p.id !== entity.id && !p.meta.parentProjectId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            ) : parentProject ? (
              <Link
                href={`/entity/${parentProject.id}`}
                className="inline-flex items-center gap-1 rounded bg-indigo-500/10 px-2 py-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                ↳ Slice of {parentProject.title}
              </Link>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  if (entity.type === "decision") {
    return (
      <div className="space-y-3 pt-2 border-t text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => {
                onChangeStatus(e.target.value);
                if (!editing) void onQuickSave({ status: e.target.value });
              }}
              className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
            >
              <option value="proposed">Proposed</option>
              <option value="accepted">Accepted</option>
              <option value="superseded">Superseded</option>
              <option value="revisited">Revisited</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
              Date
            </label>
            <input
              type="date"
              value={meta.date || ""}
              onChange={(e) => {
                const nextMeta = { ...meta, date: e.target.value };
                onChangeMeta(nextMeta);
                if (!editing) void onQuickSave({ meta: { date: e.target.value } });
              }}
              className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase text-[var(--text-muted)] mb-1">
              Linked Project <span className="text-rose-500">*</span>
            </label>
            <ProjectSelect
              value={meta.projectId || ""}
              projects={projects}
              allowEmpty={false}
              placeholder="Select a project..."
              ariaLabel="Linked Project"
              onChange={(nextProjectId) => {
                if (!nextProjectId) return;
                const nextMeta = { ...meta, projectId: nextProjectId };
                onChangeMeta(nextMeta);
                if (!editing) {
                  void onQuickSave({ meta: { projectId: nextProjectId } });
                }
              }}
              className="w-full rounded-lg border bg-[var(--bg-app)] px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <div className="rounded-lg border bg-[var(--bg-app)] p-3">
            <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Context
            </div>
            {editing ? (
              <textarea
                rows={3}
                value={meta.context || ""}
                onChange={(e) =>
                  onChangeMeta((m) => ({ ...m, context: e.target.value }))
                }
                className="w-full bg-transparent focus:outline-none"
              />
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {entity.meta.context || "—"}
              </p>
            )}
          </div>
          <div className="rounded-lg border bg-[var(--bg-app)] p-3">
            <div className="text-[10px] font-semibold uppercase text-amber-600 dark:text-amber-400 mb-1">
              Decision
            </div>
            {editing ? (
              <textarea
                rows={3}
                value={meta.decision || ""}
                onChange={(e) =>
                  onChangeMeta((m) => ({ ...m, decision: e.target.value }))
                }
                className="w-full bg-transparent focus:outline-none"
              />
            ) : (
              <p className="text-xs text-[var(--text-primary)] font-medium">
                {entity.meta.decision || "—"}
              </p>
            )}
          </div>
          <div className="rounded-lg border bg-[var(--bg-app)] p-3">
            <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)] mb-1">
              Rationale &amp; Trade-offs
            </div>
            {editing ? (
              <textarea
                rows={3}
                value={meta.rationale || ""}
                onChange={(e) =>
                  onChangeMeta((m) => ({ ...m, rationale: e.target.value }))
                }
                className="w-full bg-transparent focus:outline-none"
              />
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {entity.meta.rationale || "—"}
              </p>
            )}
          </div>
        </div>

        {(editing ||
          entity.meta.teamsLink ||
          (entity.meta.stakeholders &&
            entity.meta.stakeholders.length > 0)) && (
          <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] uppercase text-[var(--text-muted)]">
                Teams Reminder:
              </span>
              {(entity.meta.stakeholders || []).map((name) => {
                const stk = findStakeholderByName(allEntities, name);
                const url = stk
                  ? buildTeamsChatUrl(
                      resolveStakeholderTeamsInput(stk),
                      `Following up on decision: "${entity.title}" (${entity.status || "proposed"})`
                    )
                  : null;
                if (!url) return null;
                return (
                  <a
                    key={name}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Message {name}
                  </a>
                );
              })}
              {entity.meta.teamsLink &&
                (() => {
                  const directUrl = buildTeamsChatUrl(
                    entity.meta.teamsLink,
                    `Following up on decision: "${entity.title}" (${entity.status || "proposed"})`
                  );
                  return directUrl ? (
                    <a
                      href={directUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
                    >
                      <MessageSquare className="w-3 h-3" />
                      Message on Teams
                    </a>
                  ) : null;
                })()}
            </div>
            {editing && (
              <input
                value={meta.teamsLink || ""}
                onChange={(e) =>
                  onChangeMeta((m) => ({
                    ...m,
                    teamsLink: e.target.value || (null as unknown as undefined),
                  }))
                }
                placeholder="Teams link or email/UPN (optional)"
                className="w-64 rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
              />
            )}
          </div>
        )}
      </div>
    );
  }

  if (entity.type === "stakeholder") {
    const displayedEmail =
      entity.meta.email ||
      (entity.meta.teamsLink && !/^https?:\/\//i.test(entity.meta.teamsLink)
        ? entity.meta.teamsLink
        : "");
    const teamsUrl = buildTeamsChatUrl(resolveStakeholderTeamsInput(entity));

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t text-xs">
        <div>
          <span className="block text-[10px] uppercase text-[var(--text-muted)]">
            Role
          </span>
          {editing ? (
            <input
              value={meta.role || ""}
              onChange={(e) =>
                onChangeMeta((m) => ({ ...m, role: e.target.value }))
              }
              className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
            />
          ) : (
            <span className="font-medium">{entity.meta.role || "—"}</span>
          )}
        </div>
        <div>
          <span className="block text-[10px] uppercase text-[var(--text-muted)]">
            Team
          </span>
          {editing ? (
            <input
              value={meta.team || ""}
              onChange={(e) =>
                onChangeMeta((m) => ({ ...m, team: e.target.value }))
              }
              className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
            />
          ) : (
            <span className="font-medium">{entity.meta.team || "—"}</span>
          )}
        </div>
        <div>
          <span className="block text-[10px] uppercase text-[var(--text-muted)]">
            Email ID
          </span>
          {editing ? (
            <input
              type="email"
              value={meta.email || ""}
              onChange={(e) =>
                onChangeMeta((m) => ({
                  ...m,
                  email: e.target.value || (null as unknown as undefined),
                }))
              }
              placeholder="name@company.com"
              className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
            />
          ) : editingEmail ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmedEmail = emailDraft.trim();
                const hadLegacyEmailInTeamsLink =
                  Boolean(entity.meta.teamsLink) &&
                  !/^https?:\/\//i.test(entity.meta.teamsLink || "");
                // Pass explicit null so the server deletes cleared keys from meta
                await onPatchMetaRaw({
                  email: trimmedEmail || null,
                  ...(hadLegacyEmailInTeamsLink ? { teamsLink: null } : {}),
                });
                setEditingEmail(false);
              }}
              className="mt-1 flex items-center gap-1"
            >
              <input
                type="email"
                autoFocus
                value={emailDraft}
                onChange={(e) => setEmailDraft(e.target.value)}
                placeholder="name@company.com"
                className="min-w-0 flex-1 rounded border bg-[var(--bg-app)] px-2 py-1 text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                title="Save email ID"
                className="rounded border bg-[var(--accent)] px-1.5 py-1 text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setEditingEmail(false)}
                className="rounded border px-1.5 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
            </form>
          ) : displayedEmail ? (
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="font-medium break-all">{displayedEmail}</span>
              <button
                type="button"
                onClick={() => {
                  setEmailDraft(displayedEmail);
                  setEditingEmail(true);
                }}
                title="Edit email ID"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Edit3 className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEmailDraft("");
                setEditingEmail(true);
              }}
              className="mt-0.5 inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
            >
              <Plus className="w-3 h-3" />
              Add email ID
            </button>
          )}
        </div>
        <div>
          <span className="block text-[10px] uppercase text-[var(--text-muted)]">
            Teams Link
          </span>
          {editing ? (
            <input
              value={meta.teamsLink || ""}
              onChange={(e) =>
                onChangeMeta((m) => ({
                  ...m,
                  teamsLink: e.target.value || (null as unknown as undefined),
                }))
              }
              placeholder="Auto-linked from email, or custom URL"
              className="mt-1 w-full rounded border bg-[var(--bg-app)] px-2 py-1"
            />
          ) : teamsUrl ? (
            <a
              href={teamsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-300 hover:underline"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Message on Teams
            </a>
          ) : (
            <span className="text-[var(--text-muted)]">
              Add email ID to link
            </span>
          )}
        </div>
      </div>
    );
  }

  if (entity.type === "meeting") {
    const linkedProjectId = meta.projectId || "";
    const attendeesList = meta.attendees || [];
    const attendeeLowerSet = new Set(
      attendeesList.map((a) => a.trim().toLowerCase())
    );
    const availableStakeholders = allEntities.filter(
      (e) =>
        e.type === "stakeholder" &&
        !attendeeLowerSet.has(e.title.trim().toLowerCase())
    );

    const updateAttendees = (nextAttendees: string[]) => {
      onChangeMeta((m) => ({ ...m, attendees: nextAttendees }));
      if (!editing) {
        void onQuickSave({ meta: { attendees: nextAttendees } });
      }
    };

    return (
      <div className="space-y-2.5 pt-2 border-t text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-4 flex-wrap">
          <span>
            Date: {entity.meta.date || entity.created_at.slice(0, 10)}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase text-[var(--text-muted)]">
              Project <span className="text-rose-500">*</span>
            </span>
            <ProjectSelect
              value={linkedProjectId}
              projects={projects}
              allowEmpty={false}
              placeholder="Select a project..."
              ariaLabel="Linked Project"
              onChange={(nextProjectId) => {
                if (!nextProjectId) return;
                const nextMeta = { ...meta, projectId: nextProjectId };
                onChangeMeta(nextMeta);
                if (!editing) {
                  void onQuickSave({ meta: { projectId: nextProjectId } });
                }
              }}
              className="rounded-lg border bg-[var(--bg-app)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>Attendees:</span>
            {attendeesList.map((a) => (
              <span
                key={a}
                className="inline-flex items-center gap-1 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2 py-0.5 text-[11px]"
              >
                {a}
                <button
                  type="button"
                  onClick={() =>
                    updateAttendees(attendeesList.filter((item) => item !== a))
                  }
                  title={`Remove ${a}`}
                  aria-label={`Remove ${a}`}
                  className="hover:text-rose-800 dark:hover:text-rose-200"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {availableStakeholders.length > 0 && (
              <AssigneeSelect
                value=""
                stakeholders={availableStakeholders}
                allowEmpty={false}
                placeholder="+ Add attendee"
                ariaLabel="Add attendee"
                onChange={(nextName) => {
                  if (!nextName) return;
                  if (attendeeLowerSet.has(nextName.trim().toLowerCase())) return;
                  updateAttendees([...attendeesList, nextName]);
                }}
                className="rounded border bg-[var(--bg-app)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
              />
            )}
          </div>
        </div>
        {!linkedProjectId && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
            This meeting is not linked to a project yet. Please select a project above.
          </div>
        )}
      </div>
    );
  }

  return null;
}
