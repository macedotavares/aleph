// What the save path's held files still take from here, until the split's
// last step (docs/plans/split-placements.md, step 7). Every placement,
// reference and breadcrumb service has a module of its own; these names stay
// here as one-way re-exports, each with the files it serves.

// Re-exported for the files the save path holds, until the split's last step
// (docs/plans/split-placements.md, seam 3): session/reload.ts.
export { buildAncestorPaths } from './ancestor-paths.js'
// Re-exported for the files the save path holds, until the split's last step
// (seam 5): org-sync/snapshot.ts (batchLinkOnlyTargets) and
// org-sync/snapshot.test.ts (batchLinkOnlyTargets, linkRowCloneOf).
export { batchLinkOnlyTargets, linkRowCloneOf } from './complete-rows.js'
// Re-exported for the org-sync tests the save path holds, until the split's
// last step (seam 6): getChildren for clone-repairs, clone-same-parent,
// date-links, fields-are-schema, link-label-brackets, notes-roundtrip,
// options-from-search, row-ids-and-times, serialize-canonical, snapshot,
// tag-authoring and tag-integrity; countChildRows for snapshot.
export { countChildRows, getChildren } from './child-rows.js'
// Re-exported for the org-sync tests the save path holds, until the split's
// last step (seam 7): datetime and property-values-roundtrip.
export { getBlockReferences } from './references.js'
// Re-exported for the org-sync test the save path holds, until the split's
// last step (seam 9): snapshot.
export { pinBlock } from './favorites.js'
// Re-exported for the tests the save path holds, until the split's last step
// (seam 10): createPlacement for document/devices and the org-sync tests
// kept-index, properties-anchor, row-ids-and-times, snapshot, tag-integrity
// and trash-render; removePlacement for fields-are-schema,
// properties-anchor and trash-render; movePlacement for document/devices and
// the org-sync tests fields-are-schema, kept-index, org-writer,
// properties-anchor, row-ids-and-times, step-pages and tag-authoring.
export { createPlacement, movePlacement, removePlacement } from './placement-edits.js'
// Re-exported for the files the save path holds, until the split's last step
// (seam 11): cloneTarget for org-sync/clone-repairs.ts; convertToClone for the
// org-sync tests clone-same-parent, date-links, notes-roundtrip and
// trash-render; restoreRemovedRow and reifyPlacementToWrapper for
// trash-render.
export { cloneTarget, convertToClone, reifyPlacementToWrapper, restoreRemovedRow } from './clones.js'

// `stripOrgLinks` lives in org-links.ts. The importers the save path holds
// take it from here until their release (docs/plans/open-services-loop.md,
// step 4).
export { stripOrgLinks } from './org-links.js'
