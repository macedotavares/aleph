export { historyStore } from './history-store.js'
export {
  beginNoteEdit,
  beginTextEdit,
  updateNoteEdit,
  updateTextEdit,
  flushTextEdit,
  untrackTextEdits,
  snapshotActiveTextEdit,
  pushSnapshot,
} from './text-edit-coalesce.js'
export type { TextEditSnapshot } from './text-edit-coalesce.js'
export {
  setRawForRecord,
  recordMovePlacement,
  recordDeleteRendering,
  recordDissolveLibraryNode,
  recordDeleteTag,
  recordPromoteAdhocKey,
  recordAddToTagFields,
  recordRemovePropertyValue,
  recordReorderPropertyValues,
  recordRebindPropertyValueRef,
  recordConvertToClone,
  recordSetBlockNote,
  recordSetTaskState,
  recordReifyPlacementToWrapper,
} from './record.js'
export type { Command, Batch } from './types.js'
export { RecordedLocalDataService } from './recorded-data-service.js'
