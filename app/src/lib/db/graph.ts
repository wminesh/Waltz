import type {
  Entity,
  EntityBriefing,
  EntityType,
  GraphData,
  GraphEdge,
  GraphEdgeKind,
  RelatedContextItem,
  StakeholderPrepBrief,
} from "../types";
import { getDb } from "./connection";
import { getBacklinks, getEntity, listEntities } from "./entities";
import { matchesPersonName } from "./helpers";
import { listTasks } from "./tasks";

function inferEdgeKind(
  sourceType: EntityType,
  targetType: EntityType
): GraphEdgeKind {
  if (
    (sourceType === "meeting" && targetType === "decision") ||
    (sourceType === "decision" && targetType === "meeting")
  ) {
    return "decided";
  }
  if (
    (sourceType === "decision" && targetType === "project") ||
    (sourceType === "project" && targetType === "decision")
  ) {
    return "shapes";
  }
  if (
    (sourceType === "meeting" && targetType === "stakeholder") ||
    (sourceType === "stakeholder" && targetType === "meeting")
  ) {
    return "attended";
  }
  if (
    (sourceType === "capture" || sourceType === "note") &&
    targetType === "project"
  ) {
    return "informs";
  }
  if (sourceType === "project" && targetType === "project") {
    return "relates";
  }
  return "mentions";
}

export function getGraphData(filters?: {
  types?: EntityType[];
  tag?: string;
}): GraphData {
  const db = getDb();
  const entities = listEntities({ tag: filters?.tag }).filter((e) =>
    filters?.types && filters.types.length > 0
      ? filters.types.includes(e.type)
      : true
  );
  const entityMap = new Map<string, Entity>();
  const entityByTitle = new Map<string, Entity>();
  for (const e of entities) {
    entityMap.set(e.id, e);
    entityByTitle.set(e.title.toLowerCase(), e);
  }

  // Exclude tasks whose source entity has been soft-deleted
  const openTaskRows = db
    .prepare(
      `SELECT t.source_entity_id, t.project_id
       FROM tasks t
       LEFT JOIN entities src ON src.id = t.source_entity_id
       WHERE t.done = 0 AND t.archived_at IS NULL
         AND (src.id IS NULL OR src.deleted_at IS NULL)`
    )
    .all() as Array<{
    source_entity_id: string | null;
    project_id: string | null;
  }>;

  const openTaskCountMap = new Map<string, number>();
  for (const row of openTaskRows) {
    if (row.source_entity_id && entityMap.has(row.source_entity_id)) {
      openTaskCountMap.set(
        row.source_entity_id,
        (openTaskCountMap.get(row.source_entity_id) || 0) + 1
      );
    }
    if (
      row.project_id &&
      row.project_id !== row.source_entity_id &&
      entityMap.has(row.project_id)
    ) {
      openTaskCountMap.set(
        row.project_id,
        (openTaskCountMap.get(row.project_id) || 0) + 1
      );
    }
  }

  const links = db
    .prepare("SELECT source_id, target_id, context_snippet FROM links")
    .all() as Array<{
    source_id: string;
    target_id: string;
    context_snippet: string;
  }>;

  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (edge: GraphEdge) => {
    if (edge.source === edge.target) return;
    const key = `${edge.source}->${edge.target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push(edge);
  };

  for (const l of links) {
    const src = entityMap.get(l.source_id);
    const tgt = entityMap.get(l.target_id);
    if (!src || !tgt) continue;
    addEdge({
      source: l.source_id,
      target: l.target_id,
      kind: inferEdgeKind(src.type, tgt.type),
      snippet: l.context_snippet || "",
    });
  }

  // Derive implicit edges from entity metadata when not already explicitly linked
  for (const src of entities) {
    if (src.meta.projectId && entityMap.has(src.meta.projectId)) {
      const tgt = entityMap.get(src.meta.projectId)!;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: inferEdgeKind(src.type, tgt.type),
        snippet: "Linked via project metadata",
        implicit: true,
      });
    }
    if (src.meta.parentProjectId && entityMap.has(src.meta.parentProjectId)) {
      const tgt = entityMap.get(src.meta.parentProjectId)!;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: inferEdgeKind(src.type, tgt.type),
        snippet: "Slice of parent project",
        implicit: true,
      });
    }
    if (src.meta.meetingId && entityMap.has(src.meta.meetingId)) {
      const tgt = entityMap.get(src.meta.meetingId)!;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind: inferEdgeKind(src.type, tgt.type),
        snippet: "Linked via meeting metadata",
        implicit: true,
      });
    }
    const peopleRefs = [
      ...(src.meta.attendees || []),
      ...(src.meta.stakeholders || []),
    ];
    for (const ref of peopleRefs) {
      const clean = ref.replace(/^\[\[|\]\]$/g, "").trim();
      const tgt =
        entityMap.get(clean) || entityByTitle.get(clean.toLowerCase());
      if (!tgt) continue;
      addEdge({
        source: src.id,
        target: tgt.id,
        kind:
          src.type === "meeting"
            ? "attended"
            : inferEdgeKind(src.type, tgt.type),
        snippet: `Listed in ${src.type} metadata`,
        implicit: true,
      });
    }
  }

  const degreeMap = new Map<string, number>();
  for (const e of edges) {
    degreeMap.set(e.source, (degreeMap.get(e.source) || 0) + 1);
    degreeMap.set(e.target, (degreeMap.get(e.target) || 0) + 1);
  }

  return {
    nodes: entities.map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      status: e.status,
      horizon: e.horizon,
      updated_at: e.updated_at,
      tags: e.tags || [],
      degree: degreeMap.get(e.id) || 0,
      openTaskCount: openTaskCountMap.get(e.id) || 0,
    })),
    edges,
  };
}

export function getRelatedContext(
  entityId: string,
  limit = 8
): RelatedContextItem[] {
  const graph = getGraphData();
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const targetNode = nodeMap.get(entityId);
  if (!targetNode) return [];

  const adj = new Map<string, Set<string>>();
  for (const e of graph.edges) {
    if (!adj.has(e.source)) adj.set(e.source, new Set());
    if (!adj.has(e.target)) adj.set(e.target, new Set());
    adj.get(e.source)!.add(e.target);
    adj.get(e.target)!.add(e.source);
  }

  const directNeighbors = adj.get(entityId) || new Set<string>();
  const candidates = new Map<
    string,
    { score: number; reasons: Set<string> }
  >();

  const addCandidate = (id: string, points: number, reason: string) => {
    if (id === entityId || directNeighbors.has(id)) return;
    let entry = candidates.get(id);
    if (!entry) {
      entry = { score: 0, reasons: new Set() };
      candidates.set(id, entry);
    }
    entry.score += points;
    entry.reasons.add(reason);
  };

  // 2-hop graph paths
  for (const midId of directNeighbors) {
    const midNode = nodeMap.get(midId);
    if (!midNode) continue;
    const hop2Set = adj.get(midId);
    if (!hop2Set) continue;
    for (const hop2Id of hop2Set) {
      addCandidate(hop2Id, 2, `via ${midNode.title}`);
    }
  }

  // Shared #tags
  const targetTags = new Set(targetNode.tags);
  if (targetTags.size > 0) {
    for (const node of graph.nodes) {
      if (node.id === entityId || directNeighbors.has(node.id)) continue;
      for (const tag of node.tags) {
        if (targetTags.has(tag)) {
          addCandidate(node.id, 1, `via #${tag}`);
        }
      }
    }
  }

  const items: RelatedContextItem[] = [];
  for (const [id, data] of candidates.entries()) {
    const node = nodeMap.get(id);
    if (!node) continue;
    items.push({
      id: node.id,
      type: node.type,
      title: node.title,
      status: node.status,
      updated_at: node.updated_at,
      score: data.score,
      reasons: Array.from(data.reasons).slice(0, 3),
    });
  }

  items.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.updated_at.localeCompare(a.updated_at);
  });

  return items.slice(0, limit);
}

export function getEntityBriefing(entityId: string): EntityBriefing | null {
  const entity = getEntity(entityId);
  if (!entity) return null;

  const graph = getGraphData();
  const adj = new Map<string, Set<string>>();
  for (const e of graph.edges) {
    if (!adj.has(e.source)) adj.set(e.source, new Set());
    if (!adj.has(e.target)) adj.set(e.target, new Set());
    adj.get(e.source)!.add(e.target);
    adj.get(e.target)!.add(e.source);
  }

  const hop1 = adj.get(entityId) || new Set<string>();
  const hop2 = new Set<string>();
  for (const mid of hop1) {
    for (const next of adj.get(mid) || []) {
      if (next !== entityId && !hop1.has(next)) {
        hop2.add(next);
      }
    }
  }

  const scopeIds = new Set<string>([entityId, ...hop1, ...hop2]);
  const allEntities = listEntities();
  const scopedEntities = allEntities.filter((e) => scopeIds.has(e.id));

  const hopRank = (id: string) => (id === entityId ? 0 : hop1.has(id) ? 1 : 2);

  const projects = scopedEntities
    .filter((e) => e.type === "project")
    .sort(
      (a, b) =>
        hopRank(a.id) - hopRank(b.id) ||
        b.updated_at.localeCompare(a.updated_at)
    )
    .map((p) => ({
      id: p.id,
      title: p.title,
      status: p.status,
      horizon: p.horizon,
    }));

  const decisionPriority: Record<string, number> = {
    revisited: 0,
    proposed: 1,
    accepted: 2,
    superseded: 3,
  };
  const decisions = scopedEntities
    .filter((e) => e.type === "decision" && e.id !== entityId)
    .sort((a, b) => {
      const pa = decisionPriority[a.status] ?? 4;
      const pb = decisionPriority[b.status] ?? 4;
      if (pa !== pb) return pa - pb;
      return b.updated_at.localeCompare(a.updated_at);
    })
    .map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      updated_at: d.updated_at,
    }));

  const recentMeetings = scopedEntities
    .filter((e) => e.type === "meeting" && e.id !== entityId)
    .sort((a, b) => {
      const da = a.meta.date || a.updated_at;
      const dbDate = b.meta.date || b.updated_at;
      return dbDate.localeCompare(da);
    })
    .slice(0, 5)
    .map((m) => ({
      id: m.id,
      title: m.title,
      date: m.meta.date || "",
      updated_at: m.updated_at,
    }));

  const projectIds = new Set(projects.map((p) => p.id));
  const openTasks = listTasks({ done: false })
    .filter(
      (t) =>
        t.source_entity_id === entityId ||
        (t.source_entity_id && hop1.has(t.source_entity_id)) ||
        (t.project_id && projectIds.has(t.project_id)) ||
        (entity.type === "stakeholder" &&
          matchesPersonName(t.assignee, entity.title))
    )
    .map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      due_date: t.due_date,
      assignee: t.assignee,
      project_title: t.project_title || null,
    }));

  const lines: string[] = [
    `# Briefing: ${entity.title} (${entity.type})`,
    "",
  ];
  if (projects.length > 0) {
    lines.push("## Linked Projects");
    for (const p of projects) {
      lines.push(
        `- **${p.title}** — ${p.status || "no status"}${p.horizon ? ` (${p.horizon})` : ""}`
      );
    }
    lines.push("");
  }
  if (decisions.length > 0) {
    lines.push("## Decisions");
    for (const d of decisions) {
      lines.push(`- **${d.title}** — ${d.status || "proposed"}`);
    }
    lines.push("");
  }
  if (openTasks.length > 0) {
    lines.push("## Open Tasks");
    for (const t of openTasks) {
      const details = [
        t.priority ? `priority: ${t.priority}` : "",
        t.assignee ? `assignee: ${t.assignee}` : "",
        t.due_date ? `due: ${t.due_date}` : "",
        t.project_title ? `project: ${t.project_title}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(`- [ ] ${t.title}${details ? ` _(${details})_` : ""}`);
    }
    lines.push("");
  }
  if (recentMeetings.length > 0) {
    lines.push("## Recent Meetings");
    for (const m of recentMeetings) {
      lines.push(`- **${m.title}**${m.date ? ` (${m.date})` : ""}`);
    }
    lines.push("");
  }

  return {
    entity: {
      id: entity.id,
      type: entity.type,
      title: entity.title,
      status: entity.status,
      updated_at: entity.updated_at,
      meta: entity.meta,
    },
    projects,
    decisions,
    recentMeetings,
    openTasks,
    markdown: lines.join("\n").trim(),
  };
}

export function getStakeholderPrepBrief(
  stakeholderId: string
): StakeholderPrepBrief | null {
  const stakeholder = getEntity(stakeholderId);
  if (!stakeholder || stakeholder.type !== "stakeholder") {
    return null;
  }

  const name = stakeholder.title.trim();
  const nameLower = name.toLowerCase();
  const allTasks = listTasks({ done: false });
  const assignedTasks = allTasks.filter((t) =>
    matchesPersonName(t.assignee, name)
  );

  const backlinks = getBacklinks(stakeholderId);
  const backlinkSourceIds = new Set(backlinks.map((b) => b.source_id));

  const decisions = listEntities({ type: "decision" });
  const pendingDecisions = decisions.filter((d) => {
    const isPending =
      d.status === "proposed" || d.status === "revisited" || !d.status;
    if (!isPending) return false;
    const inStakeholders = (d.meta.stakeholders || []).some((s) =>
      matchesPersonName(s, name)
    );
    return (
      inStakeholders ||
      backlinkSourceIds.has(d.id) ||
      d.body.toLowerCase().includes(nameLower)
    );
  });

  const meetings = listEntities({ type: "meeting" });
  const recentMeetings = meetings
    .filter((m) => {
      const attended = (m.meta.attendees || []).some((a) =>
        matchesPersonName(a, name)
      );
      return attended || backlinkSourceIds.has(m.id);
    })
    .slice(0, 5)
    .map((meeting) => ({
      meeting,
      blockers: (meeting.meta.blockers || []).filter((b) => b.trim().length > 0),
      risks: (meeting.meta.risks || []).filter((r) => r.risk?.trim().length > 0),
    }));

  return {
    stakeholder,
    assignedTasks,
    pendingDecisions,
    recentMeetings,
    recentMentions: backlinks.slice(0, 10),
  };
}
