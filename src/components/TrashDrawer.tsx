"use client";

import React, { useEffect, useState } from "react";
import { useModals, useWorkspace } from "./ThemeProvider";
import { EntityTypeBadge } from "./EntityBadge";
import type { Entity } from "@/lib/types";
import { RotateCcw, Trash2, X } from "lucide-react";

export function TrashDrawer() {
  const { trashOpen, setTrashOpen } = useModals();
  const { refreshTick, triggerRefresh } = useWorkspace();
  const [items, setItems] = useState<Entity[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const requestKey = trashOpen ? `open:${refreshTick}` : null;
  const loading = Boolean(requestKey) && loadedKey !== requestKey;

  useEffect(() => {
    if (!trashOpen || !requestKey) return;
    const controller = new AbortController();
    fetch("/api/trash", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) {
          if (data) setItems(data.entities || []);
          setLoadedKey(requestKey);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadedKey(requestKey);
      });
    return () => controller.abort();
  }, [trashOpen, requestKey]);

  useEffect(() => {
    if (!trashOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTrashOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trashOpen, setTrashOpen]);

  if (!trashOpen) return null;

  const handleAction = async (id: string, action: "restore" | "purge") => {
    setBusyId(id);
    try {
      const res = await fetch("/api/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      if (res.ok) {
        setItems((prev) => prev.filter((item) => item.id !== id));
        triggerRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (items.length === 0) return;
    if (!confirmEmpty) {
      setConfirmEmpty(true);
      return;
    }
    setEmptying(true);
    try {
      const res = await fetch("/api/trash", { method: "DELETE" });
      if (res.ok) {
        setItems([]);
        setConfirmEmpty(false);
        triggerRefresh();
      }
    } finally {
      setEmptying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={() => setTrashOpen(false)}
    >
      <div
        className="w-full max-w-md h-full bg-[var(--bg-elevated)] border-l shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-[var(--text-muted)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Trash
            </h2>
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-muted)]">
              {items.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <div className="flex items-center gap-1.5">
                {confirmEmpty && (
                  <button
                    type="button"
                    onClick={() => setConfirmEmpty(false)}
                    className="rounded-md px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={emptying}
                  onClick={handleEmptyTrash}
                  className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-500/20 disabled:opacity-50 transition-colors"
                >
                  {emptying
                    ? "Emptying..."
                    : confirmEmpty
                      ? "Confirm Empty"
                      : "Empty Trash"}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setTrashOpen(false)}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              Loading trashed items...
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                Trash is empty
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Deleted projects, meetings, decisions, captures, and notes appear
                here for recovery.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const busy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-lg border bg-[var(--bg-card)] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <EntityTypeBadge type={item.type} />
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          {item.deleted_at
                            ? new Date(item.deleted_at).toLocaleDateString()
                            : ""}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate mt-1">
                        {item.title}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(item.id, "restore")}
                      className="inline-flex items-center gap-1 rounded-md border bg-[var(--bg-inset)] hover:bg-[var(--bg-hover)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(item.id, "purge")}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 hover:bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-500 disabled:opacity-50 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete permanently
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
