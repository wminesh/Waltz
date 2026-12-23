"use client";

import React, { useState } from "react";
import {
  buildMailtoUrl,
  buildMeetingUpdateBrief,
  resolveMeetingAttendeeEmails,
} from "@/lib/meeting-email";
import type { Entity, TaskItem } from "@/lib/types";
import { Check, Copy, ExternalLink, Mail, Plus, X } from "lucide-react";

interface MeetingEmailModalProps {
  meeting: Entity;
  tasks: TaskItem[];
  stakeholders: Entity[];
  onClose: () => void;
}

export function MeetingEmailModal({
  meeting,
  tasks,
  stakeholders,
  onClose,
}: MeetingEmailModalProps) {
  const initialBrief = buildMeetingUpdateBrief({ meeting, tasks });
  const [recipients, setRecipients] = useState<string[]>(() =>
    resolveMeetingAttendeeEmails(meeting.meta.attendees, stakeholders)
  );
  const [newEmail, setNewEmail] = useState("");
  const [subject, setSubject] = useState(initialBrief.subject);
  const [body, setBody] = useState(initialBrief.body);
  const [copied, setCopied] = useState(false);

  const handleAddRecipient = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEmail.trim();
    if (!clean) return;
    if (!recipients.some((r) => r.toLowerCase() === clean.toLowerCase())) {
      setRecipients((prev) => [...prev, clean]);
    }
    setNewEmail("");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const mailtoUrl = buildMailtoUrl({ to: recipients, subject, body });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[8vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            Email Meeting Update
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {/* Recipients */}
          <div className="space-y-1.5">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              To (Stakeholders)
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {recipients.map((email) => (
                <span
                  key={email}
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-xs text-indigo-600 dark:text-indigo-300"
                >
                  <span>{email}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setRecipients((prev) => prev.filter((r) => r !== email))
                    }
                    className="hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {recipients.length === 0 && (
                <span className="text-xs text-[var(--text-muted)]">
                  No attendee emails resolved — add recipients below.
                </span>
              )}
            </div>
            <form onSubmit={handleAddRecipient} className="flex gap-2">
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Add recipient email..."
                className="flex-1 rounded-lg border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={!newEmail.trim()}
                className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-sidebar)] hover:bg-[var(--bg-hover)] disabled:opacity-40 px-2.5 py-1.5 text-xs font-medium"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </form>
          </div>

          {/* Subject */}
          <div className="space-y-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Subject
            </label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium"
            />
          </div>

          {/* Body */}
          <div className="space-y-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Update Brief (Key Outcomes, Action Items, Dependencies)
            </label>
            <textarea
              rows={11}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border bg-[var(--bg-card)] px-3 py-2 text-xs font-mono leading-relaxed"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Brief</span>
                </>
              )}
            </button>
            <a
              href={mailtoUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in Mail</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
