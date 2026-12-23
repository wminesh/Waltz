"use client";

import React, { useState } from "react";
import {
  buildMailtoUrl,
  buildMeetingUpdateBrief,
  resolveMeetingAttendeeEmails,
} from "@/lib/meeting-email";
import { EmailRecipientsFields } from "./EmailRecipientsFields";
import type { Entity, TaskItem } from "@/lib/types";
import { Check, Copy, ExternalLink, Mail, X } from "lucide-react";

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
  const [toRecipients, setToRecipients] = useState<string[]>(() =>
    resolveMeetingAttendeeEmails(meeting.meta.attendees, stakeholders)
  );
  const [ccRecipients, setCcRecipients] = useState<string[]>([]);
  const [subject, setSubject] = useState(initialBrief.subject);
  const [body, setBody] = useState(initialBrief.body);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      const headerLines = [
        toRecipients.length > 0 ? `To: ${toRecipients.join(", ")}` : null,
        ccRecipients.length > 0 ? `Cc: ${ccRecipients.join(", ")}` : null,
        `Subject: ${subject}`,
      ]
        .filter(Boolean)
        .join("\n");
      await navigator.clipboard.writeText(`${headerLines}\n\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const mailtoUrl = buildMailtoUrl({
    to: toRecipients,
    cc: ccRecipients,
    subject,
    body,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[6vh] px-4"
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

        <div className="p-4 space-y-3 max-h-[84vh] overflow-y-auto">
          <EmailRecipientsFields
            stakeholders={stakeholders}
            to={toRecipients}
            cc={ccRecipients}
            onChangeTo={setToRecipients}
            onChangeCc={setCcRecipients}
          />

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

          <div className="space-y-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Update Brief (Key Outcomes, Action Items, Dependencies)
            </label>
            <textarea
              rows={10}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border bg-[var(--bg-card)] px-3 py-2 text-xs font-mono leading-relaxed"
            />
          </div>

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
