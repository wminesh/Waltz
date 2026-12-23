"use client";

import React, { useEffect, useState } from "react";
import { buildMailtoUrl } from "@/lib/meeting-email";
import { buildStakeholderContextualEmail } from "@/lib/stakeholder-prep";
import { EmailRecipientsFields } from "./EmailRecipientsFields";
import type { Entity, StakeholderPrepBrief } from "@/lib/types";
import { Check, Copy, ExternalLink, Loader2, Mail, X } from "lucide-react";

interface StakeholderEmailModalProps {
  stakeholderId: string;
  initialBrief?: StakeholderPrepBrief | null;
  stakeholders?: Entity[];
  onClose: () => void;
}

export function StakeholderEmailModal({
  stakeholderId,
  initialBrief = null,
  stakeholders: externalStakeholders,
  onClose,
}: StakeholderEmailModalProps) {
  const initialDraft = initialBrief
    ? buildStakeholderContextualEmail(initialBrief)
    : null;

  const [loading, setLoading] = useState(!initialBrief);
  const [error, setError] = useState("");
  const [fetchedStakeholders, setFetchedStakeholders] = useState<Entity[]>([]);
  const [toRecipients, setToRecipients] = useState<string[]>(
    initialDraft?.to || []
  );
  const [ccRecipients, setCcRecipients] = useState<string[]>([]);
  const [subject, setSubject] = useState(initialDraft?.subject || "");
  const [body, setBody] = useState(initialDraft?.body || "");
  const [copied, setCopied] = useState(false);

  const stakeholders = externalStakeholders ?? fetchedStakeholders;

  useEffect(() => {
    if (externalStakeholders) return;
    let cancelled = false;
    fetch("/api/entities?type=stakeholder")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.entities) {
          setFetchedStakeholders(d.entities);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [externalStakeholders]);

  useEffect(() => {
    if (initialBrief) return;
    let cancelled = false;
    fetch(`/api/stakeholders/${encodeURIComponent(stakeholderId)}/prep`)
      .then(async (r) => {
        if (!r.ok) {
          throw new Error("Could not load stakeholder context.");
        }
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        const brief = data?.brief as StakeholderPrepBrief | undefined;
        if (!brief) {
          setError("Stakeholder not found.");
          setLoading(false);
          return;
        }
        const draft = buildStakeholderContextualEmail(brief);
        setToRecipients(draft.to);
        setSubject(draft.subject);
        setBody(draft.body);
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [stakeholderId, initialBrief]);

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
            Contextual Email to Stakeholder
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
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Compiling stakeholder context...
            </div>
          ) : error ? (
            <div className="py-8 text-center text-xs text-rose-500">
              {error}
            </div>
          ) : (
            <>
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
                  Email Body (Open Tasks, Pending Decisions, Blockers &amp; Risks)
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
                      <span>Copy Email</span>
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
