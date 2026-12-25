"use client";
import { entityHref } from "@/lib/static-mode";

import React from "react";
import Link from "next/link";
import type { Entity } from "@/lib/types";

interface MarkdownViewProps {
  content: string;
  entitiesByTitle?: Map<string, Entity>;
  onToggleCheckbox?: (lineIndex: number, nextDone: boolean) => void;
  onTagClick?: (tag: string) => void;
}

export function MarkdownView({
  content,
  entitiesByTitle,
  onToggleCheckbox,
  onTagClick,
}: MarkdownViewProps) {
  if (!content.trim()) {
    return (
      <p className="text-sm italic text-[var(--text-muted)]">No notes yet.</p>
    );
  }

  const lines = content.split(/\r?\n/);

  const renderInline = (text: string) => {
    // Split on [[WikiLink]], [label](safe-url), #tag, `code`, **bold**, *italic*
    const parts = text.split(
      /(\[\[[^[\]]+\]\]|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|(?:^|\s)#[a-zA-Z][a-zA-Z0-9_-]*|`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g
    );
    return parts.map((part, i) => {
      if (!part) return null;

      if (part.startsWith("[[") && part.endsWith("]]")) {
        const inner = part.slice(2, -2);
        const [rawTitle, rawAlias] = inner.split("|");
        const title = rawTitle.trim();
        const display = (rawAlias || rawTitle).trim();
        const target = entitiesByTitle?.get(title.toLowerCase());
        if (target) {
          return (
            <Link
              key={i}
              href={entityHref(target.id)}
              className="inline-flex items-center rounded bg-indigo-500/12 px-1.5 py-0.5 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20 font-medium transition-colors"
            >
              {display}
            </Link>
          );
        }
        return (
          <span
            key={i}
            className="inline-flex items-center rounded bg-zinc-500/15 px-1.5 py-0.5 text-[var(--text-secondary)] font-medium"
          >
            {display}
          </span>
        );
      }

      const mdLink = /^\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)$/.exec(part);
      if (mdLink) {
        const [, label, href] = mdLink;
        const isExternal = /^https?:\/\//i.test(href);
        if (isExternal) {
          return (
            <a
              key={i}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80"
            >
              {label}
            </a>
          );
        }
        return (
          <Link
            key={i}
            href={href}
            className="text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80"
          >
            {label}
          </Link>
        );
      }

      const tagMatch = /^(\s*)#([a-zA-Z][a-zA-Z0-9_-]*)$/.exec(part);
      if (tagMatch) {
        const leading = tagMatch[1];
        const tagName = tagMatch[2].toLowerCase();
        return (
          <React.Fragment key={i}>
            {leading}
            <button
              type="button"
              onClick={() => onTagClick?.(tagName)}
              className="inline-flex items-center rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-600 dark:text-sky-300 hover:bg-sky-500/20 transition-colors"
            >
              #{tagName}
            </button>
          </React.Fragment>
        );
      }

      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={i}
            className="rounded bg-zinc-500/15 px-1 py-0.5 font-mono text-[12px]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }

      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={i} className="font-semibold text-[var(--text-primary)]">
            {part.slice(2, -2)}
          </strong>
        );
      }

      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        return (
          <em key={i} className="italic text-[var(--text-secondary)]">
            {part.slice(1, -1)}
          </em>
        );
      }

      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
      {lines.map((line, idx) => {
        const checkboxMatch = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line);
        if (checkboxMatch) {
          const done = checkboxMatch[1].toLowerCase() === "x";
          return (
            <label
              key={idx}
              className="flex items-start gap-2.5 py-0.5 cursor-pointer group"
            >
              <input
                type="checkbox"
                checked={done}
                onChange={() => onToggleCheckbox?.(idx, !done)}
                className="mt-1 h-4 w-4 rounded border-zinc-400 accent-indigo-500 cursor-pointer"
              />
              <span
                className={
                  done
                    ? "line-through text-[var(--text-muted)]"
                    : "text-[var(--text-primary)]"
                }
              >
                {renderInline(checkboxMatch[2])}
              </span>
            </label>
          );
        }

        if (line.startsWith("> ")) {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-[var(--border-strong)] pl-3 py-0.5 text-xs text-[var(--text-secondary)] bg-[var(--bg-inset)]/50 rounded-r"
            >
              {renderInline(line.slice(2))}
            </blockquote>
          );
        }

        if (line.startsWith("#### ")) {
          return (
            <h5
              key={idx}
              className="pt-1.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              {renderInline(line.slice(5))}
            </h5>
          );
        }
        if (line.startsWith("### ")) {
          return (
            <h4
              key={idx}
              className="pt-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              {renderInline(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3
              key={idx}
              className="pt-2 text-sm font-semibold text-[var(--text-primary)]"
            >
              {renderInline(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h2
              key={idx}
              className="pt-2 text-base font-semibold text-[var(--text-primary)]"
            >
              {renderInline(line.slice(2))}
            </h2>
          );
        }
        if (/^\s*[-*]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] shrink-0" />
              <span>{renderInline(line.replace(/^\s*[-*]\s+/, ""))}</span>
            </div>
          );
        }
        if (!line.trim()) {
          return <div key={idx} className="h-1.5" />;
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}
