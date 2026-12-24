"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Optional secondary text or indentation for hierarchical items (e.g. thin slices). */
  indent?: boolean;
  /** Optional extra text to match during search. */
  searchText?: string;
}

interface SearchableComboboxProps {
  value: string;
  options: ComboboxOption[];
  onChange: (nextValue: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyOptionLabel?: string;
  noMatchesLabel?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export function SearchableCombobox({
  value,
  options,
  onChange,
  placeholder = "Select...",
  searchPlaceholder = "Type to filter...",
  emptyOptionLabel,
  noMatchesLabel = "No matches",
  ariaLabel,
  className = "rounded border bg-[var(--bg-inset)] px-2 py-1 text-xs",
  disabled = false,
}: SearchableComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const displayLabel = useMemo(() => {
    if (selectedOption) return selectedOption.label.replace(/^\s*↳\s*/, "");
    if (value) return value;
    return emptyOptionLabel || placeholder;
  }, [selectedOption, value, emptyOptionLabel, placeholder]);

  const allItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: ComboboxOption[] = [];
    if (
      emptyOptionLabel !== undefined &&
      (!q || emptyOptionLabel.toLowerCase().includes(q))
    ) {
      list.push({ value: "", label: emptyOptionLabel });
    }
    for (const opt of options) {
      const hay = (opt.searchText || opt.label).toLowerCase();
      if (!q || hay.includes(q)) {
        list.push(opt);
      }
    }
    return list;
  }, [options, query, emptyOptionLabel]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minWidth = 220;
    const maxWidth = Math.min(340, window.innerWidth - 16);
    const width = Math.min(maxWidth, Math.max(rect.width, minWidth));
    const left = Math.max(
      8,
      Math.min(rect.left, window.innerWidth - width - 8)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > spaceBelow;
    const top = openUpward ? rect.top - 4 : rect.bottom + 4;
    setCoords({ top, left, width, openUpward });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    updatePosition();
    setQuery("");
    setHighlightIdx(0);
    setOpen(true);
  }, [disabled, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      close();
    };
    const handleKeyCapture = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        triggerRef.current?.focus();
      }
    };
    const handleScroll = (e: Event) => {
      if (popoverRef.current?.contains(e.target as Node)) return;
      close();
    };
    const handleResize = () => close();

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyCapture, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyCapture, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open, close]);

  const selectOption = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      close();
    },
    [onChange, close]
  );

  const safeHighlightIdx =
    allItems.length === 0 ? -1 : Math.min(highlightIdx, allItems.length - 1);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (allItems.length > 0) {
        setHighlightIdx((prev) => (prev + 1) % allItems.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (allItems.length > 0) {
        setHighlightIdx((prev) => (prev - 1 + allItems.length) % allItems.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (safeHighlightIdx >= 0 && allItems[safeHighlightIdx]) {
        selectOption(allItems[safeHighlightIdx].value);
      }
    }
  };

  const isUnselected = !value;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else openMenu();
        }}
        className={`inline-flex items-center justify-between gap-1.5 text-left transition-colors ${className} ${
          isUnselected ? "text-[var(--text-muted)]" : ""
        }`}
      >
        <span className="truncate">{displayLabel}</span>
        <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUpward ? "translateY(-100%)" : undefined,
              zIndex: 70,
            }}
            className="rounded-lg border bg-[var(--bg-elevated)] shadow-xl overflow-hidden"
          >
            <div className="flex items-center gap-1.5 border-b px-2.5 py-1.5 bg-[var(--bg-inset)]">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightIdx(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </div>

            <div
              role="listbox"
              aria-label={ariaLabel}
              className="max-h-56 overflow-y-auto p-1"
            >
              {allItems.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-[var(--text-muted)] text-center">
                  {noMatchesLabel}
                </div>
              ) : (
                allItems.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === safeHighlightIdx;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => selectOption(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                        isHighlighted
                          ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)]"
                      } ${opt.indent ? "pl-5" : ""}`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
