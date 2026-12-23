"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/ThemeProvider";
import { buildTeamsChatUrl, resolveStakeholderTeamsInput } from "@/lib/teams";
import type { Entity } from "@/lib/types";
import { ClipboardList, MessageSquare, Plus, Users } from "lucide-react";

export default function StakeholdersPage() {
  const { refreshTick, triggerRefresh, openStakeholderPrep } = useApp();
  const router = useRouter();
  const [stakeholders, setStakeholders] = useState<Entity[]>([]);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [team, setTeam] = useState("");
  const [email, setEmail] = useState("");
  const [teamsLink, setTeamsLink] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/entities?type=stakeholder");
    if (res.ok) {
      const d = await res.json();
      setStakeholders(d.entities || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await fetch("/api/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "stakeholder",
        title: name.trim(),
        status: "active",
        meta: {
          role: role.trim(),
          team: team.trim(),
          email: email.trim() || undefined,
          teamsLink: teamsLink.trim() || undefined,
        },
        body: "",
      }),
    });
    if (res.ok) {
      const { entity } = await res.json();
      setCreating(false);
      setName("");
      setRole("");
      setTeam("");
      setEmail("");
      setTeamsLink("");
      triggerRefresh();
      router.push(`/entity/${entity.id}`);
    }
  };

  const filtered = stakeholders.filter((s) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      s.title.toLowerCase().includes(q) ||
      (s.meta.role || "").toLowerCase().includes(q) ||
      (s.meta.team || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[var(--accent-text)]" />
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Stakeholders
            </h1>
            <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border text-[var(--text-secondary)]">
              {filtered.length}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            People you work with, their priorities, and every meeting, decision,
            and project they&apos;re linked to.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] shadow-[var(--shadow-sm)] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Stakeholder
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border bg-[var(--bg-card)] shadow-[var(--shadow-sm)] overflow-hidden"
        >
          <div className="border-b bg-[var(--bg-inset)] px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            New Stakeholder
          </div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name..."
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm"
              />
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Role (e.g. VP of Engineering)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <input
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                placeholder="Team / Org"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email ID (links to Teams)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs"
              />
              <input
                value={teamsLink}
                onChange={(e) => setTeamsLink(e.target.value)}
                placeholder="Custom Teams URL (optional)"
                className="rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs sm:col-span-2"
              />
            </div>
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
                Save Stakeholder
              </button>
            </div>
          </div>
        </form>
      )}

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter stakeholders by name, role, or team..."
        className="w-full max-w-sm rounded-md border bg-[var(--bg-card)] px-3 py-1.5 text-xs"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filtered.map((s) => {
          const teamsUrl = buildTeamsChatUrl(resolveStakeholderTeamsInput(s));
          return (
            <div
              key={s.id}
              onClick={() => router.push(`/entity/${s.id}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/entity/${s.id}`);
                }
              }}
              className="group rounded-lg border bg-[var(--bg-card)] p-4 shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] transition-colors space-y-2 cursor-pointer flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-md border bg-[var(--bg-inset)] text-[var(--text-primary)] flex items-center justify-center font-mono font-semibold text-xs shrink-0">
                    {s.title
                      .split(" ")
                      .map((w) => w[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors truncate">
                      {s.title}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {[s.meta.role, s.meta.team].filter(Boolean).join(" · ") ||
                        "Stakeholder"}
                    </p>
                  </div>
                </div>
                {s.body && (
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2 pt-1">
                    {s.body.replace(/[#*[\]`]/g, "")}
                  </p>
                )}
              </div>
              <div className="pt-2 border-t flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openStakeholderPrep(s.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded border bg-[var(--bg-inset)] hover:border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)] transition-colors"
                >
                  <ClipboardList className="w-3 h-3" />
                  1:1 Prep
                </button>
                {teamsUrl && (
                  <a
                    href={teamsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 rounded border bg-[var(--bg-inset)] hover:border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Teams
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
