import {
  createEntity,
  getDb,
  listEntities,
  listTasks,
  reindexEntity,
  updateEntity,
  updateTask,
} from "./db";
import {
  formatMeetingMarkdown,
  parseMeetingReport,
  type ParsedActionItem,
  type ParsedDecisionItem,
  type ParsedMeetingReport,
} from "./meeting-report-parser";
import type { DecisionStatus, Entity } from "./types";

export interface StakeholderCandidate {
  name: string;
  existingId: string | null;
  isNew: boolean;
}

export interface ImportPreview {
  report: ParsedMeetingReport;
  suggestedProjectId: string | null;
  existingMeeting: {
    id: string;
    title: string;
    date: string;
  } | null;
  stakeholders: StakeholderCandidate[];
  projects: Array<{ id: string; title: string; status: string }>;
}

export interface CommitImportInput {
  text: string;
  title?: string;
  date?: string;
  projectId?: string | null;
  newProjectTitle?: string | null;
  updateMeetingId?: string | null;
  createStakeholders?: string[];
  decisions?: Array<
    Pick<
      ParsedDecisionItem,
      "id" | "title" | "dependenciesRisks" | "evidence" | "mappedStatus"
    > & { include?: boolean }
  >;
  actionItems?: Array<
    ParsedActionItem & { include?: boolean }
  >;
}

export interface CommitImportResult {
  meetingId: string;
  projectId: string | null;
  projectCreated: boolean;
  meetingUpdated: boolean;
  createdStakeholders: number;
  decisionsCreated: number;
  decisionsUpdated: number;
  tasksSynced: number;
}

function tokenize(str: string): Set<string> {
  return new Set(
    str
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function suggestProject(
  report: ParsedMeetingReport,
  projects: Entity[]
): string | null {
  if (projects.length === 0) return null;
  const reportText = [
    report.title,
    report.subtitle,
    ...report.executiveSummary,
  ].join(" ");
  const reportTokens = tokenize(reportText);
  if (reportTokens.size === 0) return null;

  let bestId: string | null = null;
  let bestScore = 0;

  for (const proj of projects) {
    const projTitle = proj.title.toLowerCase();
    let score = 0;
    if (reportText.toLowerCase().includes(projTitle)) {
      score += 5;
    }
    const projTokens = tokenize(`${proj.title} ${proj.meta.summary || ""}`);
    for (const tok of projTokens) {
      if (reportTokens.has(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = proj.id;
    }
  }

  return bestScore >= 2 ? bestId : null;
}

function resolveStakeholderName(
  rawName: string,
  allStakeholders: Entity[],
  participants: string[]
): { canonical: string; existing: Entity | null } {
  const trimmed = rawName.trim();
  if (!trimmed) return { canonical: "", existing: null };

  const lower = trimmed.toLowerCase();
  const exact = allStakeholders.find((s) => s.title.toLowerCase() === lower);
  if (exact) return { canonical: exact.title, existing: exact };

  // First-name match against participants first, then existing stakeholders
  if (!trimmed.includes(" ")) {
    const participantMatches = participants.filter((p) =>
      p.toLowerCase().startsWith(`${lower} `)
    );
    if (participantMatches.length === 1) {
      const full = participantMatches[0];
      const existing =
        allStakeholders.find((s) => s.title.toLowerCase() === full.toLowerCase()) ||
        null;
      return { canonical: existing ? existing.title : full, existing };
    }

    const stakeholderMatches = allStakeholders.filter((s) =>
      s.title.toLowerCase().startsWith(`${lower} `)
    );
    if (stakeholderMatches.length === 1) {
      return {
        canonical: stakeholderMatches[0].title,
        existing: stakeholderMatches[0],
      };
    }
  }

  return { canonical: trimmed, existing: null };
}

export function buildImportPreview(text: string): ImportPreview {
  const report = parseMeetingReport(text);
  const projects = listEntities({ type: "project" });
  const existingStakeholders = listEntities({ type: "stakeholder" });
  const existingMeetings = listEntities({ type: "meeting" });

  // Collect all unique people (participants + action item owners)
  const peopleMap = new Map<string, StakeholderCandidate>();
  const addPerson = (raw: string) => {
    const { canonical, existing } = resolveStakeholderName(
      raw,
      existingStakeholders,
      report.participants
    );
    if (!canonical) return;
    const key = canonical.toLowerCase();
    if (!peopleMap.has(key)) {
      peopleMap.set(key, {
        name: canonical,
        existingId: existing?.id ?? null,
        isNew: !existing,
      });
    }
  };

  for (const p of report.participants) addPerson(p);
  for (const a of report.actionItems) {
    if (a.owner) {
      addPerson(a.owner);
      const resolved = resolveStakeholderName(
        a.owner,
        existingStakeholders,
        report.participants
      );
      a.owner = resolved.canonical;
    }
  }

  // Match existing meeting by title (+ date if both have dates)
  const reportTitleLower = report.title.trim().toLowerCase();
  const matchedMeeting =
    existingMeetings.find((m) => {
      if (m.title.trim().toLowerCase() !== reportTitleLower) return false;
      if (report.date && m.meta.date) {
        return m.meta.date === report.date;
      }
      return true;
    }) || null;

  return {
    report,
    suggestedProjectId: suggestProject(report, projects),
    existingMeeting: matchedMeeting
      ? {
          id: matchedMeeting.id,
          title: matchedMeeting.title,
          date: matchedMeeting.meta.date || "",
        }
      : null,
    stakeholders: Array.from(peopleMap.values()),
    projects: projects.map((p) => ({
      id: p.id,
      title: p.title,
      status: p.status,
    })),
  };
}

export function commitMeetingImport(
  input: CommitImportInput
): CommitImportResult {
  const db = getDb();
  const report = parseMeetingReport(input.text);
  const existingStakeholders = listEntities({ type: "stakeholder" });

  const finalTitle = (input.title || report.title).trim() || "Imported Meeting";
  const finalDate =
    input.date !== undefined
      ? input.date
      : report.date || new Date().toISOString().slice(0, 10);
  const newProjectTitle = (input.newProjectTitle || "").trim();

  const selectedActions: ParsedActionItem[] = (
    input.actionItems ?? report.actionItems.map((a) => ({ ...a, include: true }))
  )
    .filter((a) => a.include !== false)
    .map((a) => ({
      ...a,
      owner: a.owner
        ? resolveStakeholderName(a.owner, existingStakeholders, report.participants)
            .canonical
        : "",
    }));

  const selectedDecisions: ParsedDecisionItem[] = (
    input.decisions ?? report.decisions.map((d) => ({ ...d, include: true }))
  )
    .filter((d) => d.include !== false)
    .map((d) => ({
      id: d.id,
      title: d.title,
      dependenciesRisks: d.dependenciesRisks,
      status: d.mappedStatus,
      mappedStatus: d.mappedStatus as DecisionStatus,
      evidence: d.evidence,
    }));

  const runTx = db.transaction((): CommitImportResult => {
    let finalProjectId: string | undefined = input.projectId || undefined;
    let projectCreated = false;

    if (!finalProjectId && newProjectTitle) {
      const existingProj = listEntities({ type: "project" }).find(
        (p) => p.title.toLowerCase() === newProjectTitle.toLowerCase()
      );
      if (existingProj) {
        finalProjectId = existingProj.id;
      } else {
        const createdProj = createEntity({
          type: "project",
          title: newProjectTitle,
          status: "in_progress",
          horizon: "now",
          meta: {
            summary: report.executiveSummary[0] || "",
          },
          body: report.executiveSummary[0]
            ? `## Summary\n${report.executiveSummary[0]}\n`
            : "",
        });
        finalProjectId = createdProj.id;
        projectCreated = true;
      }
    }

    let createdStakeholders = 0;
    const stakeholderNamesToCreate = input.createStakeholders ?? [];
    for (const name of stakeholderNamesToCreate) {
      const clean = name.trim();
      if (!clean) continue;
      const already = listEntities({ type: "stakeholder" }).some(
        (s) => s.title.toLowerCase() === clean.toLowerCase()
      );
      if (!already) {
        createEntity({
          type: "stakeholder",
          title: clean,
          meta: {},
          body: "",
        });
        createdStakeholders++;
      }
    }

    // Upsert decisions first so meeting reindex can link [[Decision Title]]
    let decisionsCreated = 0;
    let decisionsUpdated = 0;
    const allDecisions = listEntities({ type: "decision" });

    for (const dec of selectedDecisions) {
      const existingDecision = input.updateMeetingId
        ? allDecisions.find(
            (d) =>
              d.meta.meetingId === input.updateMeetingId &&
              (d.meta.externalId === dec.id ||
                d.title.toLowerCase() === dec.title.toLowerCase())
          )
        : undefined;

      const contextParts: string[] = [];
      if (dec.dependenciesRisks) {
        contextParts.push(`Dependencies / Risks: ${dec.dependenciesRisks}`);
      }
      if (dec.evidence) {
        contextParts.push(`Source Evidence: ${dec.evidence}`);
      }

      if (existingDecision) {
        updateEntity(existingDecision.id, {
          title: dec.title,
          status: dec.mappedStatus,
          meta: {
            date: finalDate,
            projectId: finalProjectId,
            meetingId: input.updateMeetingId || undefined,
            externalId: dec.id,
            decision: dec.title.replace(/^[A-Z]+-\d+:\s*/i, ""),
            context: contextParts.join("\n"),
            stakeholders: report.participants,
          },
        });
        decisionsUpdated++;
      } else {
        const created = createEntity({
          type: "decision",
          title: dec.title,
          status: dec.mappedStatus,
          meta: {
            date: finalDate,
            projectId: finalProjectId,
            externalId: dec.id,
            decision: dec.title.replace(/^[A-Z]+-\d+:\s*/i, ""),
            context: contextParts.join("\n"),
            stakeholders: report.participants,
          },
          body: "",
        });
        // We'll attach meetingId after meeting is created if new
        if (input.updateMeetingId) {
          updateEntity(created.id, {
            meta: { meetingId: input.updateMeetingId },
          });
        }
        decisionsCreated++;
        allDecisions.push(created);
      }
    }

    // Create or update meeting
    const meetingBody = formatMeetingMarkdown(report, {
      actionItems: selectedActions,
      decisions: selectedDecisions,
    });

    let meeting: Entity;
    let meetingUpdated = false;

    const meetingMeta = {
      subtitle: report.subtitle || undefined,
      date: finalDate,
      duration: report.duration || undefined,
      projectId: finalProjectId,
      attendees: report.participants,
      summary: report.executiveSummary.join("\n\n") || undefined,
      keyOutcomes: report.keyOutcomes,
      blockers: report.primaryBlocker,
      risks: report.risks,
      dependencies: report.dependencies,
      workingAgreements: report.workingAgreements,
      optionsDiscussed: report.optionsDiscussed,
      traceability: report.traceability,
      sourceName: report.sourceName || undefined,
    };

    if (input.updateMeetingId) {
      const updated = updateEntity(input.updateMeetingId, {
        title: finalTitle,
        body: meetingBody,
        meta: meetingMeta,
      });
      if (!updated) {
        throw new Error("Target meeting to update was not found");
      }
      meeting = updated;
      meetingUpdated = true;
    } else {
      meeting = createEntity({
        type: "meeting",
        title: finalTitle,
        body: meetingBody,
        meta: meetingMeta,
      });

      // Attach meetingId to newly created decisions
      for (const dec of selectedDecisions) {
        const match = allDecisions.find(
          (d) =>
            !d.meta.meetingId &&
            d.meta.externalId === dec.id &&
            d.title === dec.title
        );
        if (match) {
          updateEntity(match.id, { meta: { meetingId: meeting.id } });
        }
      }
    }

    // Reindex meeting so [[Decision]] and [[Stakeholder]] links are created
    reindexEntity(db, meeting.id);

    // Enrich synced tasks with exact assignee, due_date, and project_id
    const syncedTasks = listTasks().filter(
      (t) => t.source_entity_id === meeting.id
    );
    let tasksSynced = 0;
    for (const task of syncedTasks) {
      const matchedAction = selectedActions.find((a) =>
        task.title.startsWith(`${a.id}:`)
      );
      if (matchedAction) {
        updateTask(task.id, {
          assignee: matchedAction.owner || task.assignee,
          due_date: matchedAction.dueDate || "",
          project_id: finalProjectId || null,
          done: matchedAction.done,
        });
      } else if (finalProjectId) {
        updateTask(task.id, { project_id: finalProjectId });
      }
      tasksSynced++;
    }

    return {
      meetingId: meeting.id,
      projectId: finalProjectId || null,
      projectCreated,
      meetingUpdated,
      createdStakeholders,
      decisionsCreated,
      decisionsUpdated,
      tasksSynced,
    };
  });

  return runTx();
}
