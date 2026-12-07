// What the save path's held files still take from here: names that left for
// modules of their own in docs/plans/split-blocks.md, re-exported one way
// until step 7 points each file below at its module and this file goes.

// Seam 2's importers, which step 7 points at the module:
// services/blocks.test.ts and services/tag-replace.ts.
export { rewriteFilterField } from './query-rewrite.js'
// Seam 3, for document/applier.ts, document/devices.test.ts,
// document/document.test.ts and the org-sync tests calendar-times,
// kept-index, org-writer and snapshot.
export { getOrCreateDate } from './calendar-dates.js'
// Seam 5, for the org-sync tests emacs-roundtrip, notes-roundtrip,
// properties-outline and property-values-roundtrip.
export { getBlock, getReferenceCount, getRenderingCount } from './block-reads.js'
// Seam 9, for document/devices.test.ts and the org-sync tests
// adhoc-properties, field-candidates, kept-index, options-from-search,
// properties-anchor, properties-outline, property-value-modes, snapshot,
// statements-once and tag-integrity.
export {
  createPropertyDefinition,
  deletePropertyDefinition,
  getOptionsContainer,
  getPropertyDefinition,
  getPropertyDefinitions,
  updatePropertyDefinition,
} from './property-definitions.js'
// Seam 10, for the org-sync tests adhoc-properties, field-candidates,
// fields-are-schema and tag-integrity.
export { bindTypedFieldRow, searchFieldCandidates, unbindTypedFieldRow } from './typed-field-rows.js'
// Seam 11, for document/devices.test.ts, document/document.test.ts and the
// org-sync tests adhoc-properties, datetime, kept-index, pipeline-perf,
// properties-outline, property-values-roundtrip, reload, reserved-keys,
// snapshot, tag-integrity, task-repeat and trash-render.
export { addPropertyValue, getBlockProperties, hideBlockField, rebindPropertyValueRef, removePropertyValue } from './block-properties.js'
// Seam 12, for document/devices.test.ts, document/merge-upkeep.ts,
// org-sync/load-files.ts, org-sync/reload.ts and the org-sync tests
// fields-are-schema, pipeline-perf, reload-drawer-keys, reload,
// statements-once, tag-authoring, tag-containers and tag-integrity.
export { ensureTagContainer, getTagContainer, syncTagTemplate } from './tag-blocks.js'
// Seam 13, for document/devices.test.ts and the org-sync tests kept-index,
// org-writer, pipeline-perf, snapshot, statements-once, tag-containers and
// tag-integrity.
export { addTagProperty, removeTagProperty } from './tag-schema.js'
// Seam 14, for document/devices-in-step.test.ts,
// document/devices-seeded-apart.test.ts, document/devices.test.ts,
// document/document.test.ts, document/document.ts and the org-sync tests
// calendar-times, clone-same-parent, date-links, emacs-roundtrip,
// field-candidates, fields-are-schema, kept-index, notes-roundtrip,
// options-from-search, org-writer, pipeline-perf, properties-anchor,
// property-values-roundtrip, reload, row-ids-and-times,
// search-property-values, snapshot, statements-once, step-pages,
// tag-authoring, tag-containers, tag-display-name, tag-integrity,
// task-repeat and trash-render.
export { createBlock, setBlockNote, setTaskState, updateBlock } from './block-edits.js'
// Seam 15, for document/devices.test.ts, document/document.test.ts and the
// org-sync tests kept-index, org-writer, pipeline-perf, properties-anchor,
// search-tag-clause, snapshot, statements-once, tag-authoring, tag-colours,
// tag-containers, tag-integrity, tag-library-clone and trash-render.
export { addTag, deleteTag, getTagUsage, removeTag, renameTag } from './tag-edits.js'
