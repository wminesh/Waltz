export interface ParsedWikiLink {
  title: string;
  snippet: string;
}

export interface ParsedCheckboxTask {
  lineIndex: number;
  done: boolean;
  title: string;
  firstMention: string;
}

/**
 * Extract unique [[Entity Title]] wiki-links from Markdown text.
 */
export function extractWikiLinks(text: string): ParsedWikiLink[] {
  if (!text) return [];
  const results = new Map<string, ParsedWikiLink>();
  const lines = text.split(/\r?\n/);
  const regex = /\[\[([^[\]]+?)\]\]/g;

  for (const line of lines) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      const raw = match[1].trim();
      if (!raw) continue;
      // Support [[Title|Alias]] by taking Title before |
      const title = raw.split("|")[0].trim();
      if (!title) continue;
      const key = title.toLowerCase();
      if (!results.has(key)) {
        results.set(key, {
          title,
          snippet: line.trim().slice(0, 180),
        });
      }
    }
  }
  return Array.from(results.values());
}

/**
 * Extract unique #tags from text (ignoring markdown headings like # Heading).
 */
export function extractTags(text: string): string[] {
  if (!text) return [];
  const tags = new Set<string>();
  const regex = /(?:^|[\s(])#([a-zA-Z][a-zA-Z0-9_-]{0,49})\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tags.add(match[1].toLowerCase());
  }
  return Array.from(tags);
}

/**
 * Clean Markdown syntax and imported meeting metadata suffixes from a task title
 * for readable plain-text display while preserving core meaning.
 */
export function cleanTaskTitle(raw: string): string {
  if (!raw) return "";
  let text = raw.trim();

  // Remove imported meeting owner/meta suffixes already represented by task columns
  text = text.replace(
    /\s+[—-]\s+\*Owner:\*\s+(?:\[\[[^[\]]+\]\]|[^*(]+?)(?=\s+\*\(|$)/gi,
    ""
  );
  text = text.replace(/\s+\*\((?:Due|Status|Blocker|Decisions):[^)]*\)\*\s*$/i, "");

  // Unwrap [[Title|Alias]] -> Alias, [[Title]] -> Title
  text = text.replace(/\[\[([^[\]|]+)\|([^[\]]+)\]\]/g, "$2");
  text = text.replace(/\[\[([^[\]]+)\]\]/g, "$1");

  // Unwrap [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, "$1");

  // Strip inline markdown formatting
  text = text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|\s)\*([^*]+)\*(?=\s|[.,;:!?)]|$)/g, "$1$2")
    .replace(/(^|\s)_([^_]+)_(?=\s|[.,;:!?)]|$)/g, "$1$2")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1");

  return text.replace(/\s{2,}/g, " ").trim();
}

/**
 * Extract Markdown checkbox tasks (- [ ] ... or - [x] ... or * [ ] ...).
 */
export function extractCheckboxTasks(markdown: string): ParsedCheckboxTask[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const tasks: ParsedCheckboxTask[] = [];
  const checkboxRegex = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/;
  const mentionRegex = /\[\[([^[\]|]+?)(?:\|[^[\]]+)?\]\]/;

  lines.forEach((line, index) => {
    const match = checkboxRegex.exec(line);
    if (!match) return;
    const done = match[1].toLowerCase() === "x";
    const rawTitle = match[2].trim();
    if (!rawTitle) return;
    const mentionMatch = mentionRegex.exec(rawTitle);
    const title = cleanTaskTitle(rawTitle) || rawTitle;
    tasks.push({
      lineIndex: index,
      done,
      title,
      firstMention: mentionMatch ? mentionMatch[1].trim() : "",
    });
  });

  return tasks;
}

/**
 * Toggle a specific checkbox line in Markdown by line index.
 */
export function toggleCheckboxLine(
  markdown: string,
  lineIndex: number,
  done: boolean
): string {
  const lines = markdown.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const line = lines[lineIndex];
  const updated = line.replace(
    /^(\s*[-*]\s+\[)([ xX])(\]\s+.+)$/,
    `$1${done ? "x" : " "}$3`
  );
  lines[lineIndex] = updated;
  return lines.join("\n");
}

/**
 * Remove a specific checkbox line at `lineIndex` from Markdown.
 */
export function removeCheckboxLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  lines.splice(lineIndex, 1);
  return lines.join("\n");
}

/**
 * Update the text of a specific checkbox line at `lineIndex` while preserving its bullet and check state.
 */
export function updateCheckboxLineTitle(
  markdown: string,
  lineIndex: number,
  nextTitle: string
): string {
  const lines = markdown.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const line = lines[lineIndex];
  const updated = line.replace(
    /^(\s*[-*]\s+\[[ xX]\]\s+).+$/,
    `$1${nextTitle.trim()}`
  );
  lines[lineIndex] = updated;
  return lines.join("\n");
}
