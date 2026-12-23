import type { DecisionStatus } from "./types";

export interface ParsedActionItem {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  status: string;
  done: boolean;
  blocker: string;
  linkedDecisions: string[];
}

export interface ParsedDecisionItem {
  id: string;
  title: string;
  dependenciesRisks: string;
  status: string;
  mappedStatus: DecisionStatus;
  evidence: string;
}

export interface ParsedMeetingReport {
  title: string;
  subtitle: string;
  date: string;
  rawDate: string;
  duration: string;
  participants: string[];
  actionItems: ParsedActionItem[];
  decisions: ParsedDecisionItem[];
  executiveSummary: string[];
  keyOutcomes: string[];
  primaryBlocker: string[];
  workingAgreements: Array<{ id: string; agreement: string; notes: string }>;
  optionsDiscussed: Array<{
    option: string;
    pros: string;
    cons: string;
    constraints: string;
  }>;
  risks: Array<{ risk: string; impact: string }>;
  dependencies: Array<{ dependency: string; affects: string }>;
  traceability: Record<string, string>;
  sourceName: string;
  extraSectionsMarkdown: string;
}

type SectionRole =
  | "info"
  | "actions"
  | "summary"
  | "outcomes"
  | "blockers"
  | "decisions"
  | "agreements"
  | "options"
  | "risks"
  | "dependencies"
  | "demo"
  | "traceability";

const SECTION_HEADER_RE =
  /^(?:#{1,4}\s*)?(?:\*\*)?(\d+)\.\s+(.+?)(?:\*\*)?:?$/;

const UNNUMBERED_SECTION_RE = /^(?:#{1,4}\s+(.+)|\*\*([^*\n]+?)\*\*:?)$/;

function stripMarkdownDecorators(s: string): string {
  return s
    .replace(/^#{1,4}\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/:$/, "")
    .trim();
}

function classifySection(heading: string, num?: number): SectionRole | null {
  const h = stripMarkdownDecorators(heading).toLowerCase();
  if (/^(?:meeting info(?:rmation)?|meeting details|overview & metadata)$/.test(h)) {
    return "info";
  }
  if (/^(?:action items?(?:\s+summary)?|next steps|follow-?ups?)$/.test(h)) {
    return "actions";
  }
  if (/^(?:meeting summary|executive summary)$/.test(h)) return "summary";
  if (/^(?:key )?outcomes?$/.test(h)) return "outcomes";
  if (/^(?:primary |key )?blockers?(?:\s*&\s*issues)?$/.test(h)) {
    return "blockers";
  }
  if (/^(?:key )?decisions?$/.test(h)) return "decisions";
  if (/^working agreements?$/.test(h)) return "agreements";
  if (/^options discussed$/.test(h)) return "options";
  if (/^risks?(?:\s*&\s*mitigations?)?$/.test(h)) return "risks";
  if (/^dependencies?$/.test(h)) return "dependencies";
  if (/^demo details?$/.test(h)) return "demo";
  if (/^(?:source(?:\s*(?:&|\/|and)\s*traceability)?|traceability)$/.test(h)) {
    return "traceability";
  }

  if (num !== undefined) {
    const byNum: Record<number, SectionRole> = {
      1: "info",
      2: "actions",
      3: "summary",
      4: "decisions",
      5: "agreements",
      6: "options",
      7: "risks",
      8: "dependencies",
      9: "demo",
      10: "traceability",
    };
    return byNum[num] ?? null;
  }
  return null;
}

function normalizeText(raw: string): string {
  return raw
    .replace(/\u00a0/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
}

function splitSections(text: string): {
  preamble: string[];
  sections: Map<SectionRole, { heading: string; lines: string[] }>;
} {
  const lines = normalizeText(text).split("\n");
  const preamble: string[] = [];
  const sections = new Map<SectionRole, { heading: string; lines: string[] }>();

  let currentRole: SectionRole | null = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = SECTION_HEADER_RE.exec(line);
    if (match) {
      const num = Number(match[1]);
      // Only treat top-level 1..20 as numbered sections (not 9.1, 9.2)
      if (num >= 1 && num <= 20 && !/^\d+\.\d+/.test(line)) {
        const role = classifySection(match[2], num);
        if (role) {
          currentRole = role;
          if (!sections.has(role)) {
            sections.set(role, { heading: match[2].trim(), lines: [] });
          }
          continue;
        }
      }
    }

    // Also match unnumbered headings like "## Action Items" or "**Key Outcomes**"
    // (skip subheadings inside Meeting Summary so they stay inside sec3)
    const unnumbered = UNNUMBERED_SECTION_RE.exec(line);
    const plainHeadingRole =
      !unnumbered && line.length <= 45 && !line.includes("\t") && !line.includes("|")
        ? classifySection(line)
        : null;
    const candidateHeading = unnumbered
      ? (unnumbered[1] || unnumbered[2] || "").trim()
      : plainHeadingRole
        ? line
        : "";
    if (candidateHeading) {
      const role = classifySection(candidateHeading);
      const isSummarySubheading =
        currentRole === "summary" &&
        (role === "summary" || role === "outcomes" || role === "blockers");
      if (role && !isSummarySubheading) {
        currentRole = role;
        if (!sections.has(role)) {
          sections.set(role, { heading: candidateHeading, lines: [] });
        }
        continue;
      }
    }

    if (currentRole === null) {
      if (line) preamble.push(line);
    } else {
      sections.get(currentRole)!.lines.push(line);
    }
  }

  return { preamble, sections };
}

function parsePipeTable(lines: string[]): string[][] | null {
  const tableLines = lines.filter((l) => l.startsWith("|") && l.includes("|"));
  if (tableLines.length < 2) return null;

  const PIPE_TOKEN = "\u0000PIPE\u0000";
  const rows: string[][] = [];
  for (const line of tableLines) {
    // Protect pipes inside [[Title|Alias]] wiki-links and escaped \|
    const protectedLine = line
      .replace(/\\\|/g, PIPE_TOKEN)
      .replace(/\[\[([^[\]]+)\]\]/g, (m) => m.replace(/\|/g, PIPE_TOKEN));
    const stripped = protectedLine.replace(/^\|/, "").replace(/\|$/, "");
    const cells = stripped
      .split("|")
      .map((c) => c.replaceAll(PIPE_TOKEN, "|").trim());
    // Skip markdown separator rows like | --- | --- |
    if (cells.every((c) => /^:?-{2,}:?$/.test(c) || c === "")) continue;
    rows.push(cells);
  }
  return rows.length >= 2 ? rows : null;
}

function parseTabTable(lines: string[]): string[][] | null {
  const tabLines = lines.filter((l) => l.includes("\t"));
  if (tabLines.length < 2) return null;
  return tabLines.map((l) => l.split("\t").map((c) => c.trim()));
}

function parseStructuredTable(lines: string[]): {
  headers: string[];
  rows: string[][];
} | null {
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  const pipe = parsePipeTable(nonEmpty);
  if (pipe) {
    return { headers: pipe[0], rows: pipe.slice(1) };
  }
  const tab = parseTabTable(nonEmpty);
  if (tab) {
    return { headers: tab[0], rows: tab.slice(1) };
  }
  return null;
}

function parseTableRows(
  lines: string[],
  expectedCols: number,
  options?: { idPattern?: RegExp; headerKeywords?: string[] }
): string[][] {
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return [];

  const pipe = parsePipeTable(nonEmpty);
  if (pipe) {
    return pipe.slice(1); // skip header row
  }

  const tab = parseTabTable(nonEmpty);
  if (tab) {
    return tab.slice(1);
  }

  // Line-per-cell format (copied from RTF / ChatGPT web UI)
  // Find where data starts after the header block
  let startIdx = 0;
  if (options?.idPattern) {
    const firstIdIdx = nonEmpty.findIndex((l) => options.idPattern!.test(l));
    if (firstIdIdx !== -1) {
      startIdx = firstIdIdx;
    } else {
      startIdx = Math.min(expectedCols, nonEmpty.length);
    }
  } else if (options?.headerKeywords && options.headerKeywords.length > 0) {
    // Skip initial header lines matching expected column count
    const firstMatchesHeader = options.headerKeywords.some((kw) =>
      nonEmpty[0].toLowerCase().includes(kw.toLowerCase())
    );
    startIdx = firstMatchesHeader ? Math.min(expectedCols, nonEmpty.length) : 0;
  }

  const dataLines = nonEmpty.slice(startIdx);
  const rows: string[][] = [];

  if (options?.idPattern) {
    let current: string[] = [];
    for (const line of dataLines) {
      if (options.idPattern.test(line)) {
        if (current.length > 0) {
          rows.push(padRow(current, expectedCols));
        }
        current = [line];
      } else if (current.length > 0 && current.length < expectedCols) {
        current.push(line);
      } else if (current.length >= expectedCols) {
        // Extra trailing narrative line; ignore for table row
      }
    }
    if (current.length > 0) {
      rows.push(padRow(current, expectedCols));
    }
    return rows;
  }

  for (let i = 0; i + expectedCols <= dataLines.length; i += expectedCols) {
    rows.push(dataLines.slice(i, i + expectedCols));
  }
  return rows;
}

function padRow(row: string[], len: number): string[] {
  const out = [...row];
  while (out.length < len) out.push("");
  return out.slice(0, len);
}

function normalizeDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || /not stated|unknown|tbd|n\/a|none/i.test(trimmed)) {
    return "";
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  // Extract leading ISO date if followed by time/timezone (e.g. "2026-12-23 14:00 ET")
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})\b/.exec(trimmed);
  if (isoPrefix) {
    return isoPrefix[1];
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    // Format using local calendar year/month/day to avoid UTC timezone off-by-one shifts
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return "";
}

function mapActionDone(status: string): boolean {
  return /^(done|completed|complete|closed|resolved)$/i.test(status.trim());
}

function mapDecisionStatus(status: string): DecisionStatus {
  const s = status.trim().toLowerCase();
  if (/^(agreed|accepted|approved|decided|confirmed)$/.test(s)) {
    return "accepted";
  }
  if (/^(superseded|replaced|obsolete)$/.test(s)) {
    return "superseded";
  }
  if (/^(revisited|reopened|deferred)$/.test(s)) {
    return "revisited";
  }
  return "proposed";
}

function cleanBullet(line: string): string {
  return line.replace(/^[-*•]\s+/, "").trim();
}

function makeDecisionTitle(id: string, decisionText: string): string {
  const clean = decisionText.replace(/\s+/g, " ").trim();
  const short = clean.length > 90 ? `${clean.slice(0, 87).trim()}...` : clean;
  return `${id}: ${short}`;
}

export function parseMeetingReport(rawText: string): ParsedMeetingReport {
  const { preamble, sections } = splitSections(rawText);

  // Title & subtitle from preamble
  const filteredPreamble = preamble.filter(
    (l) => !/^executive meeting report$/i.test(l)
  );
  const subtitle = filteredPreamble[0] || "";

  // 1. Meeting Information
  let topic = "";
  let rawDate = "";
  let duration = "";
  let participants: string[] = [];

  const sec1 = sections.get("info");
  if (sec1) {
    const lines = sec1.lines.filter(Boolean);
    const pipe = parsePipeTable(lines);
    const tab = parseTabTable(lines);
    if (pipe || tab) {
      const rows = (pipe || tab)!;
      for (const row of rows) {
        const key = (row[0] || "").toLowerCase();
        const val = (row[1] || "").trim();
        if (key.includes("topic") || key.includes("meeting name") || key === "meeting") topic = val;
        else if (key.includes("date")) rawDate = val;
        else if (key.includes("duration")) duration = val;
        else if (key.includes("participant") || key.includes("attendee")) {
          participants = val
            .split(/,\s*/)
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        const lineClean = stripMarkdownDecorators(lines[i]);
        const colonIdx = lineClean.indexOf(":");
        if (colonIdx > 0 && colonIdx < 32) {
          const key = lineClean.slice(0, colonIdx).toLowerCase();
          const val = lineClean.slice(colonIdx + 1).trim();
          if (val) {
            if (key.includes("topic") || key.includes("meeting name") || key === "meeting") topic = val;
            else if (key.includes("date")) rawDate = val;
            else if (key.includes("duration")) duration = val;
            else if (key.includes("participant") || key.includes("attendee")) {
              participants = val.split(/,\s*/).map((s) => s.trim()).filter(Boolean);
            }
            continue;
          }
        }
        const key = lineClean.toLowerCase();
        const val = (lines[i + 1] || "").trim();
        if (key.includes("topic") || key.includes("meeting name") || key === "meeting") {
          topic = val;
          i++;
        } else if (key.includes("date & time") || key === "date") {
          rawDate = val;
          i++;
        } else if (key === "duration") {
          duration = val;
          i++;
        } else if (key === "participants" || key === "attendees") {
          participants = val
            .split(/,\s*/)
            .map((s) => s.trim())
            .filter(Boolean);
          i++;
        }
      }
    }
  }

  // 10. Source / Traceability (parse early to enrich decisions)
  const traceability: Record<string, string> = {};
  let sourceName = "";
  const sec10 = sections.get("traceability");
  if (sec10) {
    const sourceLine = sec10.lines.find((l) => /^source:/i.test(l));
    if (sourceLine) {
      sourceName = sourceLine.replace(/^source:\s*/i, "").trim();
    }
    const rows = parseTableRows(sec10.lines, 2, {
      idPattern: /^[AD]-\d+$/i,
    });
    for (const [id, evidence] of rows) {
      if (id && evidence) {
        traceability[id.toUpperCase()] = evidence;
      }
    }
  }

  // 2. Action Item Summary
  const actionItems: ParsedActionItem[] = [];
  const sec2 = sections.get("actions");
  if (sec2) {
    const structured = parseStructuredTable(sec2.lines);
    if (structured) {
      const hLower = structured.headers.map((h) => h.toLowerCase());
      const findCol = (re: RegExp) => hLower.findIndex((h) => re.test(h));
      const idxId = findCol(/^id$/);
      const idxTitle = findCol(/action|task|item|description/);
      const idxOwner = findCol(/owner|assignee|who|responsible/);
      const idxDue = findCol(/due|deadline|date/);
      const idxStatus = findCol(/status|state/);
      const idxBlocker = findCol(/blocker|dependency/);
      const idxLinked = findCol(/linked|decision/);

      structured.rows.forEach((row, rIdx) => {
        const title =
          (idxTitle >= 0 ? row[idxTitle] : row[1] || row[0])?.trim() || "";
        if (!title) return;
        const rawId = idxId >= 0 ? row[idxId] : row[0];
        const id = /^A-\d+$/i.test(rawId || "")
          ? rawId.toUpperCase()
          : `A-${String(rIdx + 1).padStart(3, "0")}`;
        const ownerRaw = (idxOwner >= 0 ? row[idxOwner] : row[2] || "").trim();
        const dueRaw = (idxDue >= 0 ? row[idxDue] : row[3] || "").trim();
        const statusRaw = (idxStatus >= 0 ? row[idxStatus] : row[4] || "").trim();
        const blockerRaw = (
          idxBlocker >= 0 ? row[idxBlocker] : row[5] || ""
        ).trim();
        const linkedRaw = (
          idxLinked >= 0 ? row[idxLinked] : row[6] || ""
        ).trim();

        const linkedDecisions = linkedRaw
          ? linkedRaw
              .split(/[,\s]+/)
              .map((s) => s.trim())
              .filter((s) => /^D-\d+$/i.test(s))
          : [];
        actionItems.push({
          id,
          title,
          owner: /^(not stated|unassigned|none|n\/a|-|—)$/i.test(ownerRaw)
            ? ""
            : ownerRaw,
          dueDate: normalizeDate(dueRaw),
          status: statusRaw || "Open",
          done: mapActionDone(statusRaw),
          blocker: /^(none|none identified|n\/a|na|—|-)$/i.test(blockerRaw)
            ? ""
            : blockerRaw,
          linkedDecisions,
        });
      });
    } else {
      const rows = parseTableRows(sec2.lines, 7, {
        idPattern: /^A-\d+$/i,
      });
      if (rows.length > 0) {
        for (const row of rows) {
          const [id, title, owner, dueDateRaw, status, blocker, linkedRaw] =
            row;
          if (!title) continue;
          const dueDate = normalizeDate(dueDateRaw);
          const linkedDecisions = linkedRaw
            ? linkedRaw
                .split(/[,\s]+/)
                .map((s) => s.trim())
                .filter((s) => /^D-\d+$/i.test(s))
            : [];
          actionItems.push({
            id: id.toUpperCase(),
            title,
            owner: /^(not stated|unassigned|none|n\/a|-|—)$/i.test(owner)
              ? ""
              : owner,
            dueDate,
            status: status || "Open",
            done: mapActionDone(status || ""),
            blocker: /^(none|none identified|n\/a|na|—|-)$/i.test(blocker)
              ? ""
              : blocker,
            linkedDecisions,
          });
        }
      } else {
        // Fallback: bulleted / checkbox action items
        let count = 0;
        for (const rawLine of sec2.lines) {
          const line = rawLine.trim();
          if (!line) continue;
          const cbMatch = /^[-*•]\s*\[([ xX])\]\s+(.+)$/.exec(line);
          const bulletMatch = /^[-*•]\s+(.+)$/.exec(line);
          const text = cbMatch?.[2] || bulletMatch?.[1];
          if (!text) continue;
          count++;
          const done = cbMatch ? cbMatch[1].toLowerCase() === "x" : false;
          const idMatch = /^(A-\d+)\s*[:—-]\s*(.+)$/i.exec(text);
          const id = idMatch
            ? idMatch[1].toUpperCase()
            : `A-${String(count).padStart(3, "0")}`;
          const title = (idMatch ? idMatch[2] : text).trim();
          actionItems.push({
            id,
            title,
            owner: "",
            dueDate: "",
            status: done ? "Done" : "Open",
            done,
            blocker: "",
            linkedDecisions: [],
          });
        }
      }
    }
  }

  // 3. Meeting Summary
  const executiveSummary: string[] = [];
  const keyOutcomes: string[] = [];
  const primaryBlocker: string[] = [];
  const sec3 = sections.get("summary");
  if (sec3) {
    let bucket: "exec" | "outcomes" | "blocker" = "exec";
    for (const line of sec3.lines) {
      if (!line) continue;
      const inlineMatch =
        /^(?:#{1,4}\s*)?(?:\*\*|__)?(executive summary|summary|key outcomes?|outcomes?|primary blockers?|key blockers?|blockers?)(?:\*\*|__)?\s*:\s*(.+)$/i.exec(
          line
        );
      if (inlineMatch) {
        const label = inlineMatch[1].toLowerCase();
        const rest = cleanBullet(inlineMatch[2]);
        if (/outcome/.test(label)) {
          bucket = "outcomes";
          if (rest) keyOutcomes.push(rest);
        } else if (/blocker/.test(label)) {
          bucket = "blocker";
          if (rest) primaryBlocker.push(rest);
        } else {
          bucket = "exec";
          if (rest) executiveSummary.push(rest);
        }
        continue;
      }

      const headingOnly = stripMarkdownDecorators(line).toLowerCase();
      if (/^(executive )?summary$/.test(headingOnly)) {
        bucket = "exec";
        continue;
      }
      if (/^(key )?outcomes?$/.test(headingOnly)) {
        bucket = "outcomes";
        continue;
      }
      if (/^(primary |key )?blockers?$/.test(headingOnly)) {
        bucket = "blocker";
        continue;
      }
      if (sourceName && line === sourceName) continue;
      const cleaned = cleanBullet(line);
      if (bucket === "exec") executiveSummary.push(cleaned);
      else if (bucket === "outcomes") keyOutcomes.push(cleaned);
      else primaryBlocker.push(cleaned);
    }
  }

  const secOutcomes = sections.get("outcomes");
  if (secOutcomes) {
    for (const line of secOutcomes.lines) {
      if (line) keyOutcomes.push(cleanBullet(line));
    }
  }

  const secBlockers = sections.get("blockers");
  if (secBlockers) {
    for (const line of secBlockers.lines) {
      if (line) primaryBlocker.push(cleanBullet(line));
    }
  }

  // 4. Decisions
  const decisions: ParsedDecisionItem[] = [];
  const sec4 = sections.get("decisions");
  if (sec4) {
    const structured = parseStructuredTable(sec4.lines);
    if (structured) {
      const hLower = structured.headers.map((h) => h.toLowerCase());
      const findCol = (re: RegExp) => hLower.findIndex((h) => re.test(h));
      const idxId = findCol(/^id$/);
      const idxText = findCol(/decision|summary|description/);
      const idxDeps = findCol(/dependenc|risk/);
      const idxStatus = findCol(/status|state/);

      structured.rows.forEach((row, rIdx) => {
        const text =
          (idxText >= 0 ? row[idxText] : row[1] || row[0])?.trim() || "";
        if (!text) return;
        const rawId = idxId >= 0 ? row[idxId] : row[0];
        const upperId = /^D-\d+$/i.test(rawId || "")
          ? rawId.toUpperCase()
          : `D-${String(rIdx + 1).padStart(3, "0")}`;
        const depsRaw = (idxDeps >= 0 ? row[idxDeps] : row[2] || "").trim();
        const statusRaw = (
          idxStatus >= 0 ? row[idxStatus] : row[3] || ""
        ).trim();
        decisions.push({
          id: upperId,
          title: makeDecisionTitle(upperId, text),
          dependenciesRisks: /^(none|none identified|n\/a|na|—|-)$/i.test(
            depsRaw
          )
            ? ""
            : depsRaw,
          status: statusRaw || "Proposed",
          mappedStatus: mapDecisionStatus(statusRaw),
          evidence: traceability[upperId] || "",
        });
      });
    } else {
      const rows = parseTableRows(sec4.lines, 4, {
        idPattern: /^D-\d+$/i,
      });
      if (rows.length > 0) {
        for (const row of rows) {
          const [id, text, dependenciesRisks, status] = row;
          if (!text) continue;
          const upperId = id.toUpperCase();
          decisions.push({
            id: upperId,
            title: makeDecisionTitle(upperId, text),
            dependenciesRisks: /^(none|none identified|n\/a|na|—|-)$/i.test(
              dependenciesRisks
            )
              ? ""
              : dependenciesRisks,
            status: status || "Proposed",
            mappedStatus: mapDecisionStatus(status || ""),
            evidence: traceability[upperId] || "",
          });
        }
      } else {
        let count = 0;
        for (const rawLine of sec4.lines) {
          const bulletMatch = /^[-*•]\s+(.+)$/.exec(rawLine.trim());
          if (!bulletMatch) continue;
          count++;
          const text = bulletMatch[1].trim();
          const idMatch = /^(D-\d+)\s*[:—-]\s*(.+)$/i.exec(text);
          const upperId = idMatch
            ? idMatch[1].toUpperCase()
            : `D-${String(count).padStart(3, "0")}`;
          const bodyText = (idMatch ? idMatch[2] : text).trim();
          decisions.push({
            id: upperId,
            title: makeDecisionTitle(upperId, bodyText),
            dependenciesRisks: "",
            status: "Proposed",
            mappedStatus: "proposed",
            evidence: traceability[upperId] || "",
          });
        }
      }
    }
  }

  // 5. Working Agreements
  const workingAgreements: Array<{ id: string; agreement: string; notes: string }> =
    [];
  const sec5 = sections.get("agreements");
  if (sec5) {
    const rows = parseTableRows(sec5.lines, 3, {
      idPattern: /^WA-\d+$/i,
    });
    for (const [id, agreement, notes] of rows) {
      if (agreement) {
        workingAgreements.push({ id: id.toUpperCase(), agreement, notes });
      }
    }
  }

  // 6. Options Discussed
  const optionsDiscussed: Array<{
    option: string;
    pros: string;
    cons: string;
    constraints: string;
  }> = [];
  const sec6 = sections.get("options");
  if (sec6) {
    const rows = parseTableRows(sec6.lines, 4, {
      headerKeywords: ["Option"],
    });
    for (const [option, pros, cons, constraints] of rows) {
      if (option) {
        optionsDiscussed.push({ option, pros, cons, constraints });
      }
    }
  }

  // 7. Risks
  const risks: Array<{ risk: string; impact: string }> = [];
  const sec7 = sections.get("risks");
  if (sec7) {
    const rows = parseTableRows(sec7.lines, 2, {
      headerKeywords: ["Risk"],
    });
    for (const [risk, impact] of rows) {
      if (risk) risks.push({ risk, impact });
    }
  }

  // 8. Dependencies
  const dependencies: Array<{ dependency: string; affects: string }> = [];
  const sec8 = sections.get("dependencies");
  if (sec8) {
    const rows = parseTableRows(sec8.lines, 2, {
      headerKeywords: ["Dependency"],
    });
    for (const [dependency, affects] of rows) {
      if (dependency) dependencies.push({ dependency, affects });
    }
  }

  // Build extraSectionsMarkdown for sections 5–10
  const extraParts: string[] = [];
  if (workingAgreements.length > 0) {
    extraParts.push(
      "### Working Agreements\n" +
        workingAgreements
          .map((w) => `- **${w.id}**: ${w.agreement}${w.notes ? ` — *${w.notes}*` : ""}`)
          .join("\n")
    );
  }
  if (risks.length > 0) {
    extraParts.push(
      "### Risks\n" +
        risks.map((r) => `- **${r.risk}**: ${r.impact}`).join("\n")
    );
  }
  if (dependencies.length > 0) {
    extraParts.push(
      "### Dependencies\n" +
        dependencies.map((d) => `- **${d.dependency}** → *${d.affects}*`).join("\n")
    );
  }
  if (optionsDiscussed.length > 0) {
    extraParts.push(
      "### Options Discussed\n" +
        optionsDiscussed
          .map(
            (o) =>
              `- **${o.option}** (Pros: ${o.pros || "—"} | Cons: ${o.cons || "—"} | Constraints: ${o.constraints || "—"})`
          )
          .join("\n")
    );
  }
  const sec9 = sections.get("demo");
  if (sec9 && sec9.lines.some(Boolean)) {
    extraParts.push(
      "### Demo Details\n" +
        sec9.lines
          .filter(Boolean)
          .map((l) => (/^9\.\d+/.test(l) ? `#### ${l}` : `- ${cleanBullet(l)}`))
          .join("\n")
    );
  }
  if (Object.keys(traceability).length > 0) {
    extraParts.push(
      `### Source & Traceability${sourceName ? ` (${sourceName})` : ""}\n` +
        Object.entries(traceability)
          .map(([id, ev]) => `- **${id}**: ${ev}`)
          .join("\n")
    );
  }

  return {
    title: topic || subtitle || "Imported Meeting",
    subtitle,
    date: normalizeDate(rawDate),
    rawDate,
    duration,
    participants,
    actionItems,
    decisions,
    executiveSummary,
    keyOutcomes,
    primaryBlocker,
    workingAgreements,
    optionsDiscussed,
    risks,
    dependencies,
    traceability,
    sourceName,
    extraSectionsMarkdown: extraParts.join("\n\n"),
  };
}

export function formatMeetingMarkdown(
  report: ParsedMeetingReport,
  options?: {
    actionItems?: ParsedActionItem[];
    decisions?: ParsedDecisionItem[];
  }
): string {
  const parts: string[] = [];
  const actions = options?.actionItems ?? report.actionItems;
  const decisions = options?.decisions ?? report.decisions;

  if (report.subtitle && report.subtitle !== report.title) {
    parts.push(`> **Topic:** ${report.subtitle}${report.duration ? ` · **Duration:** ${report.duration}` : ""}`);
  } else if (report.duration) {
    parts.push(`> **Duration:** ${report.duration}`);
  }

  if (report.executiveSummary.length > 0) {
    parts.push("### Summary\n" + report.executiveSummary.join("\n\n"));
  }

  if (report.keyOutcomes.length > 0) {
    parts.push(
      "### Key Outcomes\n" +
        report.keyOutcomes.map((o) => `- ${o}`).join("\n")
    );
  }

  if (report.primaryBlocker.length > 0) {
    parts.push(
      "### Primary Blocker\n" +
        report.primaryBlocker.map((b) => `- ${b}`).join("\n")
    );
  }

  if (actions.length > 0) {
    const lines = actions.map((a) => {
      const check = a.done ? "x" : " ";
      const ownerTag = a.owner ? ` — *Owner:* [[${a.owner}]]` : "";
      const metaBits: string[] = [];
      if (a.dueDate) metaBits.push(`Due: ${a.dueDate}`);
      if (a.status && !a.done) metaBits.push(`Status: ${a.status}`);
      if (a.blocker) metaBits.push(`Blocker: ${a.blocker}`);
      if (a.linkedDecisions.length > 0) {
        metaBits.push(`Decisions: ${a.linkedDecisions.join(", ")}`);
      }
      const suffix = metaBits.length > 0 ? ` *(${metaBits.join(" · ")})*` : "";
      return `- [${check}] ${a.id}: ${a.title}${ownerTag}${suffix}`;
    });
    parts.push("### Action Items\n" + lines.join("\n"));
  }

  if (decisions.length > 0) {
    parts.push(
      "### Decisions\n" +
        decisions
          .map((d) => `- [[${d.title}]] *(${d.mappedStatus})*`)
          .join("\n")
    );
  }

  if (report.extraSectionsMarkdown) {
    parts.push(report.extraSectionsMarkdown);
  }

  return parts.join("\n\n");
}
