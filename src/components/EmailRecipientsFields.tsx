"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { extractEmailFromTeamsInput } from "@/lib/meeting-email";
import { resolveStakeholderTeamsInput } from "@/lib/teams";
import type { Entity } from "@/lib/types";
import { Plus, X } from "lucide-react";

interface RecipientOption {
  id: string;
  name: string;
  roleOrTeam: string;
  email: string;
}

interface SingleRecipientFieldProps {
  label: string;
  emails: string[];
  onChange: (next: string[]) => void;
  options: RecipientOption[];
  excludedEmails: Set<string>;
  placeholder: string;
}

function SingleRecipientField({
  label,
  emails,
  onChange,
  options,
  excludedEmails,
  placeholder,
}: SingleRecipientFieldProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options
      .filter((opt) => {
        if (excludedEmails.has(opt.email.toLowerCase())) return false;
        if (!q) return true;
        return (
          opt.name.toLowerCase().includes(q) ||
          opt.email.toLowerCase().includes(q) ||
          opt.roleOrTeam.toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [options, excludedEmails, query]);

  const addEmail = (email: string) => {
    const clean = email.trim();
    if (!clean) return;
    if (!emails.some((e) => e.toLowerCase() === clean.toLowerCase())) {
      onChange([...emails, clean]);
    }
    setQuery("");
    setActiveIndex(0);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && open && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp" && open && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && suggestions[activeIndex] && query.trim() && !query.includes("@")) {
        addEmail(suggestions[activeIndex].email);
      } else if (query.trim()) {
        if (query.includes("@")) {
          addEmail(query);
        } else if (suggestions[activeIndex]) {
          addEmail(suggestions[activeIndex].email);
        }
      }
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        {label}
      </label>

      {emails.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {emails.map((email) => {
            const match = options.find(
              (o) => o.email.toLowerCase() === email.toLowerCase()
            );
            return (
              <span
                key={email}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-xs text-indigo-600 dark:text-indigo-300"
              >
                <span>
                  {match ? `${match.name} <${email}>` : email}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange(emails.filter((r) => r !== email))
                  }
                  className="hover:text-rose-500"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="relative flex gap-2">
        <div className="relative flex-1">
          <input
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
              blurTimerRef.current = setTimeout(() => setOpen(false), 120);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full rounded-lg border bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
          />

          {open && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 z-30 mt-1 rounded-lg border bg-[var(--bg-elevated)] shadow-xl p-1 max-h-48 overflow-y-auto">
              {suggestions.map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addEmail(opt.email)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-xs transition-colors ${
                    idx === activeIndex
                      ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                      : "hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                  }`}
                >
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {opt.name}
                    {opt.roleOrTeam && (
                      <span className="font-normal text-[var(--text-muted)]">
                        {" "}
                        · {opt.roleOrTeam}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                    {opt.email}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!query.trim()}
          onClick={() => {
            if (query.includes("@")) {
              addEmail(query);
            } else if (suggestions[activeIndex]) {
              addEmail(suggestions[activeIndex].email);
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-sidebar)] hover:bg-[var(--bg-hover)] disabled:opacity-40 px-2.5 py-1.5 text-xs font-medium shrink-0"
        >
          <Plus className="w-3 h-3" />
          Add
        </button>
      </div>
    </div>
  );
}

interface EmailRecipientsFieldsProps {
  stakeholders: Entity[];
  to: string[];
  cc: string[];
  onChangeTo: (next: string[]) => void;
  onChangeCc: (next: string[]) => void;
}

export function EmailRecipientsFields({
  stakeholders,
  to,
  cc,
  onChangeTo,
  onChangeCc,
}: EmailRecipientsFieldsProps) {
  const options = useMemo<RecipientOption[]>(() => {
    const out: RecipientOption[] = [];
    for (const s of stakeholders) {
      const email = extractEmailFromTeamsInput(resolveStakeholderTeamsInput(s));
      if (!email) continue;
      out.push({
        id: s.id,
        name: s.title,
        roleOrTeam: [s.meta.role, s.meta.team].filter(Boolean).join(" · "),
        email,
      });
    }
    return out;
  }, [stakeholders]);

  const excluded = useMemo(
    () => new Set([...to, ...cc].map((e) => e.toLowerCase())),
    [to, cc]
  );

  return (
    <div className="space-y-2.5">
      <SingleRecipientField
        label="To"
        emails={to}
        onChange={onChangeTo}
        options={options}
        excludedEmails={excluded}
        placeholder="Type stakeholder name or email for To..."
      />
      <SingleRecipientField
        label="CC"
        emails={cc}
        onChange={onChangeCc}
        options={options}
        excludedEmails={excluded}
        placeholder="Type stakeholder name or email for CC..."
      />
    </div>
  );
}
