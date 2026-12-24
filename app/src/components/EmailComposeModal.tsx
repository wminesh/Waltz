"use client";

import React, { useEffect, useRef, useState } from "react";
import { buildMailtoUrl } from "@/lib/meeting-email";
import { EmailRecipientsFields } from "./EmailRecipientsFields";
import { ModalShell } from "./ModalShell";
import type { Entity } from "@/lib/types";
import { AlertTriangle, Check, Copy, ExternalLink, Mail } from "lucide-react";

const MAILTO_WARN_LENGTH = 1800;

interface EmailComposeModalProps {
  modalTitle: string;
  bodyLabel: string;
  copyLabel: string;
  stakeholders: Entity[];
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  onChangeTo: (next: string[]) => void;
  onChangeCc: (next: string[]) => void;
  onChangeSubject: (next: string) => void;
  onChangeBody: (next: string) => void;
  onClose: () => void;
  loading?: boolean;
  loadingLabel?: string;
  error?: string;
}

export function EmailComposeModal({
  modalTitle,
  bodyLabel,
  copyLabel,
  stakeholders,
  to,
  cc,
  subject,
  body,
  onChangeTo,
  onChangeCc,
  onChangeSubject,
  onChangeBody,
  onClose,
  loading = false,
  loadingLabel = "Loading...",
  error = "",
}: EmailComposeModalProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      const headerLines = [
        to.length > 0 ? `To: ${to.join(", ")}` : null,
        cc.length > 0 ? `Cc: ${cc.join(", ")}` : null,
        `Subject: ${subject}`,
      ]
        .filter(Boolean)
        .join("\n");
      await navigator.clipboard.writeText(`${headerLines}\n\n${body}`);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in non-secure contexts
    }
  };

  const mailtoUrl = buildMailtoUrl({ to, cc, subject, body });
  const mailtoTooLong = mailtoUrl.length > MAILTO_WARN_LENGTH;

  return (
    <ModalShell
      onClose={onClose}
      title={
        <>
          <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="truncate">{modalTitle}</span>
        </>
      }
    >
      <div className="p-4 space-y-3 max-h-[84vh] overflow-y-auto">
        {loading ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            {loadingLabel}
          </div>
        ) : error ? (
          <div className="py-8 text-center text-xs text-rose-500">{error}</div>
        ) : (
          <>
            <EmailRecipientsFields
              stakeholders={stakeholders}
              to={to}
              cc={cc}
              onChangeTo={onChangeTo}
              onChangeCc={onChangeCc}
            />

            <div className="space-y-1">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Subject
              </label>
              <input
                value={subject}
                onChange={(e) => onChangeSubject(e.target.value)}
                className="w-full rounded-lg border bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {bodyLabel}
              </label>
              <textarea
                rows={10}
                value={body}
                onChange={(e) => onChangeBody(e.target.value)}
                className="w-full rounded-lg border bg-[var(--bg-card)] px-3 py-2 text-xs font-mono leading-relaxed"
              />
            </div>

            {mailtoTooLong && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  This email is long ({mailtoUrl.length} chars) and may be
                  truncated by your mail app via <code>mailto:</code>. Use{" "}
                  <strong>{copyLabel}</strong> to paste the full message.
                </span>
              </div>
            )}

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
                    <span>{copyLabel}</span>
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
    </ModalShell>
  );
}
