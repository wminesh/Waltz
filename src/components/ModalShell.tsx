"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

interface ModalShellProps {
  title: React.ReactNode;
  onClose: () => void;
  maxWidthClass?: string;
  headerClassName?: string;
  disableEscape?: boolean;
  children: React.ReactNode;
}

/**
 * Shared modal container with click-outside and Escape-to-close handling.
 */
export function ModalShell({
  title,
  onClose,
  maxWidthClass = "max-w-2xl",
  headerClassName = "flex items-center justify-between border-b px-4 py-3",
  disableEscape = false,
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (disableEscape) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, disableEscape]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[6vh] px-4 pb-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} rounded-xl border bg-[var(--bg-elevated)] shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={headerClassName}>
          <div className="flex items-center gap-2 text-sm font-semibold min-w-0">
            {title}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
