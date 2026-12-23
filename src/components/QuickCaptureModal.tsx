"use client";

import React from "react";
import { useModals } from "./ThemeProvider";
import { QuickCaptureComposer } from "./QuickCaptureComposer";
import { ModalShell } from "./ModalShell";
import { Sparkles } from "lucide-react";

export function QuickCaptureModal() {
  const { quickCaptureOpen, setQuickCaptureOpen } = useModals();

  if (!quickCaptureOpen) return null;

  return (
    <ModalShell
      onClose={() => setQuickCaptureOpen(false)}
      maxWidthClass="max-w-2xl"
      headerClassName="flex items-center justify-between border-b bg-[var(--bg-inset)] px-4 py-2.5 gap-3"
      title={
        <span className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.06em] font-medium text-[var(--text-primary)]">
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          Quick Capture
        </span>
      }
    >
      <div className="p-4">
        <QuickCaptureComposer
          source="quick-capture-modal"
          captureRows={6}
          meetingRows={8}
          onCancel={() => setQuickCaptureOpen(false)}
          onSaved={() => setQuickCaptureOpen(false)}
        />
      </div>
    </ModalShell>
  );
}
