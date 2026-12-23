"use client";

import React from "react";
import { useApp } from "./ThemeProvider";
import { QuickCaptureComposer } from "./QuickCaptureComposer";
import { Sparkles, X } from "lucide-react";

export function QuickCaptureModal() {
  const { quickCaptureOpen, setQuickCaptureOpen } = useApp();

  if (!quickCaptureOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[10vh] px-4"
      onClick={() => setQuickCaptureOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-lg border bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b bg-[var(--bg-inset)] px-4 py-2.5 gap-3 rounded-t-lg">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.06em] font-medium text-[var(--text-primary)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            Quick Capture
          </div>
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(false)}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4">
          <QuickCaptureComposer
            source="quick-capture-modal"
            captureRows={6}
            meetingRows={8}
            onCancel={() => setQuickCaptureOpen(false)}
            onSaved={() => setQuickCaptureOpen(false)}
          />
        </div>
      </div>
    </div>
  );
}
