export type EntityType =
  | "capture"
  | "project"
  | "meeting"
  | "decision"
  | "stakeholder"
  | "note";

export type ProjectStatus =
  | "idea"
  | "planned"
  | "in_progress"
  | "blocked"
  | "shipped";

export type ProjectHorizon = "now" | "next" | "later" | "";

export type CaptureStatus = "unprocessed" | "processed" | "archived";

export type DecisionStatus =
  | "proposed"
  | "accepted"
  | "superseded"
  | "revisited";

export type ProjectUpdateKind = "update" | "movement";

export type ProjectUpdateTag =
  | "progress"
  | "blocker"
  | "milestone"
  | "scope_change"
  | "";

export interface ProjectFieldChange {
  field: "status" | "horizon" | "quarter" | "owner" | "parentProjectId";
  from: string;
  to: string;
}

export interface ProjectUpdateEntry {
  id: string;
  kind: ProjectUpdateKind;
  date: string;
  created_at: string;
  updated_at?: string;
  tag?: ProjectUpdateTag;
  body: string;
  changes?: ProjectFieldChange[];
}

export interface EntityMeta {
  // Project
  owner?: string;
  summary?: string;
  parentProjectId?: string;
  updates?: ProjectUpdateEntry[];
  // Meeting
  subtitle?: string;
  date?: string;
  duration?: string;
  attendees?: string[];
  keyOutcomes?: string[];
  blockers?: string[];
  risks?: Array<{ risk: string; impact: string }>;
  dependencies?: Array<{ dependency: string; affects: string }>;
  workingAgreements?: Array<{ id: string; agreement: string; notes: string }>;
  optionsDiscussed?: Array<{
    option: string;
    pros: string;
    cons: string;
    constraints: string;
  }>;
  traceability?: Record<string, string>;
  sourceName?: string;
  // Decision
  context?: string;
  decision?: string;
  rationale?: string;
  projectId?: string;
  meetingId?: string;
  externalId?: string;
  stakeholders?: string[];
  // Stakeholder / Decision Teams deep link
  role?: string;
  team?: string;
  teamsLink?: string;
  /** Stakeholder email ID / UPN (used as fallback for Teams chat link) */
  email?: string;
  // Capture / Note
  source?: string;
}

export interface Entity {
  id: string;
  type: EntityType;
  title: string;
  body: string;
  status: string;
  horizon: ProjectHorizon;
  quarter: string;
  meta: EntityMeta;
  is_sample: number;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  tags?: string[];
}

export interface EntityLink {
  source_id: string;
  target_id: string;
  target_title: string;
  context_snippet: string;
  source_title?: string;
  source_type?: EntityType;
  target_type?: EntityType;
  source_updated_at?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  done: boolean;
  source_entity_id: string | null;
  source_entity_title?: string | null;
  source_entity_type?: EntityType | null;
  source_line_index: number | null;
  project_id: string | null;
  project_title?: string | null;
  assignee: string;
  due_date: string;
  priority: "low" | "medium" | "high";
  is_sample: number;
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SearchResult {
  id: string;
  type: EntityType;
  title: string;
  snippet: string;
  status: string;
  tags: string[];
  updated_at: string;
}

export type GraphEdgeKind =
  | "decided"
  | "shapes"
  | "attended"
  | "informs"
  | "relates"
  | "mentions";

export interface GraphNode {
  id: string;
  type: EntityType;
  title: string;
  status: string;
  horizon: ProjectHorizon;
  updated_at: string;
  tags: string[];
  degree: number;
  openTaskCount: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  kind: GraphEdgeKind;
  snippet: string;
  implicit?: boolean;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RelatedContextItem {
  id: string;
  type: EntityType;
  title: string;
  status: string;
  updated_at: string;
  score: number;
  reasons: string[];
}

export interface EntityBriefing {
  entity: {
    id: string;
    type: EntityType;
    title: string;
    status: string;
    updated_at: string;
    meta: EntityMeta;
  };
  projects: Array<{
    id: string;
    title: string;
    status: string;
    horizon: ProjectHorizon;
  }>;
  decisions: Array<{
    id: string;
    title: string;
    status: string;
    updated_at: string;
  }>;
  recentMeetings: Array<{
    id: string;
    title: string;
    date: string;
    updated_at: string;
  }>;
  openTasks: Array<{
    id: string;
    title: string;
    priority: "low" | "medium" | "high";
    due_date: string;
    assignee: string;
    project_title: string | null;
  }>;
  markdown: string;
}

export interface StakeholderPrepBrief {
  stakeholder: Entity;
  assignedTasks: TaskItem[];
  pendingDecisions: Entity[];
  recentMeetings: Array<{
    meeting: Entity;
    blockers: string[];
    risks: Array<{ risk: string; impact: string }>;
  }>;
  recentMentions: EntityLink[];
}

export type ImportEntityStatus = "new" | "update_id" | "duplicate_title";
export type ImportEntityResolution = "merge" | "skip" | "copy";

export interface ImportPreviewEntity {
  incomingId: string;
  type: EntityType;
  title: string;
  matchStatus: ImportEntityStatus;
  matchedEntityId?: string;
  matchedEntityTitle?: string;
  defaultResolution: ImportEntityResolution;
}

export interface ImportPreviewTask {
  incomingId: string;
  title: string;
  matchStatus: "new" | "update_id";
}

export interface ImportPreviewResult {
  entities: ImportPreviewEntity[];
  tasks: ImportPreviewTask[];
  counts: {
    newEntities: number;
    updateIdEntities: number;
    duplicateTitleEntities: number;
    newTasks: number;
    updateTasks: number;
  };
}
