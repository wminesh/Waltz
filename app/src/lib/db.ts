// Barrel export for the Waltz SQLite data layer (split into cohesive repositories under ./db/)
export { closeDb, getDb, getDbPath } from "./db/connection";
export {
  VALID_ENTITY_TYPES,
  VALID_PROJECT_HORIZONS,
  VALID_TASK_PRIORITIES,
  matchesPersonName,
} from "./db/helpers";
export { reindexEntity, type ReindexOptions } from "./db/indexing";
export {
  clearSampleData,
  createEntity,
  deleteEntity,
  getAllTags,
  getBacklinks,
  getDeleteImpact,
  getEntity,
  getOutgoingLinks,
  getWorkspaceCounts,
  hasSampleData,
  listEntities,
  listTrashedEntities,
  purgeTrash,
  restoreEntity,
  updateEntity,
} from "./db/entities";
export {
  TASK_ARCHIVE_DAYS,
  archiveOldDoneTasks,
  createTask,
  deleteTask,
  getTaskById,
  listTasks,
  listTasksForEntity,
  updateTask,
} from "./db/tasks";
export { searchEntities, searchTasks } from "./db/search";
export {
  getEntityBriefing,
  getGraphData,
  getRelatedContext,
  getStakeholderPrepBrief,
} from "./db/graph";
export {
  exportAllJson,
  exportAllMarkdown,
  importAllJson,
  previewJsonImport,
  type JsonImportPayload,
} from "./db/import-export";
export {
  mergeProjects,
  mergeStakeholders,
  type MergeEntitiesResult,
  type MergeProjectsResult,
  type MergeStakeholdersResult,
} from "./db/merge";
