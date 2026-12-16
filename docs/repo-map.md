# Repo map

The most-imported exported symbols of each area, so a session finds what exists before writing it again.
Generated: `pnpm repo-map` writes this file from the source, and the commit hook refreshes it; do not edit it by hand.
A number is the count of source files that import the symbol, chasing `export *` and named re-exports, plus the files that use it as `ns.name` through `import * as ns`.
Not counted: tests, a default import, a dynamic `import()` and the `.astro` files, which are not read. A symbol nobody imports is left out.
For signatures, run `pnpm find-similar <words>` (by name, by signature, or `--like <file>`).
For what a folder is for and what it must not import, read the folder's `README.md`.

## packages/shared

Showing 50 of 746, most imported first.

- `present` (function) packages/shared/src/present.ts, 267 files
- `BlockWithPlacement` (interface) packages/shared/src/types/block.ts, 98 files
- `LIBRARY_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 87 files
- `TAGS_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 82 files
- `DAYS_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 48 files
- `PROPERTIES_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 43 files
- `FAVORITES_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 38 files
- `CODE_KIND` (const) packages/shared/src/types/block.ts, 34 files
- `newBlockId` (function) packages/shared/src/block-id.ts, 32 files
- `PrimitiveType` (type) packages/shared/src/types/block.ts, 31 files
- `Block` (interface) packages/shared/src/types/block.ts, 30 files
- `FIELDS_KIND` (const) packages/shared/src/types/block.ts, 30 files
- `FORMULA_KIND` (const) packages/shared/src/types/block.ts, 29 files
- `SearchQuery` (interface) packages/shared/src/types/search.ts, 26 files
- `contentToPlainText` (function) packages/shared/src/row-text.ts, 26 files
- `ANCHOR_BLOCK_IDS` (const) packages/shared/src/constants/index.ts, 24 files
- `TaskState` (type) packages/shared/src/types/block.ts, 24 files
- `displayTagName` (function) packages/shared/src/tag-name.ts, 24 files
- `FormulaOptions` (interface) packages/shared/src/types/formula.ts, 23 files
- `Placement` (interface) packages/shared/src/types/block.ts, 23 files
- `ROOT_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 23 files
- `formatOrgLink` (function) packages/shared/src/org-label.ts, 23 files
- `BlockKind` (type) packages/shared/src/types/block.ts, 22 files
- `TEMPLATE_KIND` (const) packages/shared/src/types/block.ts, 22 files
- `FormulaValue` (type) packages/shared/src/types/formula.ts, 21 files
- `KeptFormula` (type) packages/shared/src/types/formula.ts, 21 files
- `BlockView` (interface) packages/shared/src/types/view.ts, 20 files
- `AncestorEntry` (interface) packages/shared/src/types/ancestor.ts, 17 files
- `HOME_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 17 files
- `OPTIONS_KIND` (const) packages/shared/src/types/block.ts, 17 files
- `ChangeSet` (interface) packages/shared/src/types/change-set.ts, 16 files
- `ValuesMode` (type) packages/shared/src/types/block.ts, 16 files
- `MONTH_NAMES` (const) packages/shared/src/day-label.ts, 15 files
- `PropertyDefinition` (interface) packages/shared/src/types/block.ts, 15 files
- `ReferenceEntry` (interface) packages/shared/src/types/block.ts, 15 files
- `canonicalTagName` (function) packages/shared/src/tag-name.ts, 15 files
- `labelOf` (function) packages/shared/src/row-text.ts, 14 files
- `QUOTE_KIND` (const) packages/shared/src/types/block.ts, 13 files
- `calendarLabel` (function) packages/shared/src/calendar-names.ts, 13 files
- `hostTimeZone` (function) packages/shared/src/time-zone.ts, 13 files
- `Emphasis` (type) packages/shared/src/org-code.ts, 12 files
- `ListWindow` (interface) packages/shared/src/types/list-window.ts, 12 files
- `rankByWords` (function) packages/shared/src/search-words.ts, 12 files
- `CalendarDay` (interface) packages/shared/src/types/calendar-day.ts, 11 files
- `FieldAddress` (interface) packages/shared/src/types/block.ts, 11 files
- `TagColorValue` (type) packages/shared/src/types/tag-color.ts, 11 files
- `WorkspaceStatus` (interface) packages/shared/src/types/workspace.ts, 11 files
- `BlockProperty` (interface) packages/shared/src/types/block.ts, 10 files
- `FilterNode` (type) packages/shared/src/types/search.ts, 10 files
- `FormulaSlotShape` (interface) packages/shared/src/types/formula.ts, 10 files

## packages/org

Showing 40 of 109, most imported first.

- `flattenOrgLabel` (function) packages/org/src/links.ts, 19 files
- `OrgBlock` (interface) packages/org/src/types.ts, 11 files
- `namedByLayout` (function) packages/org/src/folder.ts, 10 files
- `indexToKey` (function) packages/org/src/position.ts, 9 files
- `joinFolder` (function) packages/org/src/folder.ts, 9 files
- `ANCHOR_IDS` (const) packages/org/src/types.ts, 8 files
- `parsePlacementLine` (function) packages/org/src/links.ts, 8 files
- `HOME_FILE` (const) packages/org/src/folder.ts, 7 files
- `parseSolePlacementHeading` (function) packages/org/src/links.ts, 6 files
- `FragmentNode` (interface) packages/org/src/fragment.ts, 5 files
- `LIBRARY_DIR` (const) packages/org/src/folder.ts, 5 files
- `parse` (function) packages/org/src/parse.ts, 5 files
- `PartRead` (interface) packages/org/src/part.ts, 4 files
- `SerializeData` (interface) packages/org/src/serialize-types.ts, 4 files
- `buildPropertySlugIndex` (function) packages/org/src/slugify.ts, 4 files
- `createdOfId` (function) packages/org/src/timestamp.ts, 4 files
- `normalizeNote` (function) packages/org/src/note.ts, 4 files
- `parseFragment` (function) packages/org/src/fragment.ts, 4 files
- `plainOrgBlock` (function) packages/org/src/types.ts, 4 files
- `yearFile` (function) packages/org/src/folder.ts, 4 files
- `ANCHOR_FILE` (const) packages/org/src/folder.ts, 3 files
- `CALENDAR_DIR` (const) packages/org/src/folder.ts, 3 files
- `PROPERTIES_KIND` (const) packages/org/src/types.ts, 3 files
- `drawerId` (function) packages/org/src/drawer-id.ts, 3 files
- `extractInlineLinks` (function) packages/org/src/property-values.ts, 3 files
- `formatOrgTimestamp` (function) packages/org/src/timestamp.ts, 3 files
- `headingLevel` (function) packages/org/src/drawer-id.ts, 3 files
- `libraryFile` (function) packages/org/src/folder.ts, 3 files
- `monthFile` (function) packages/org/src/folder.ts, 3 files
- `parseOrgLink` (function) packages/org/src/links.ts, 3 files
- `parsePreamble` (function) packages/org/src/parse.ts, 3 files
- `parsePropertyValues` (function) packages/org/src/property-values.ts, 3 files
- `placementKey` (function) packages/org/src/serialize-types.ts, 3 files
- `resolveDrawerKey` (function) packages/org/src/slugify.ts, 3 files
- `scanSections` (function) packages/org/src/sections.ts, 3 files
- `splitText` (function) packages/org/src/folder.ts, 3 files
- `unescapeOrgLabel` (const) packages/org/src/links.ts, 3 files
- `PropertyDef` (interface) packages/org/src/serialize-types.ts, 2 files
- `PropertyValues` (interface) packages/org/src/serialize-types.ts, 2 files
- `RESERVED_KEYS` (const) packages/org/src/types.ts, 2 files

## packages/api

Showing 9 of 9, most imported first.

- `router` (const) packages/api/src/trpc.ts, 2 files
- `ApiRequest` (type) packages/api/src/trpc.ts, 1 file
- `ApiResponse` (type) packages/api/src/trpc.ts, 1 file
- `appRouter` (const) packages/api/src/routers/_app.ts, 1 file
- `blocksRouter` (const) packages/api/src/routers/blocks.ts, 1 file
- `blocksService` (const) packages/api/src/services/blocks.ts, 1 file
- `config` (const) packages/api/src/config.ts, 1 file
- `createContext` (function) packages/api/src/trpc.ts, 1 file
- `publicProcedure` (const) packages/api/src/trpc.ts, 1 file

## packages/embeddings

Showing 5 of 5, most imported first.

- `APP_MODEL` (const) packages/embeddings/src/models.ts, 5 files
- `Embedder` (interface) packages/embeddings/src/embedder.ts, 2 files
- `createOnnxEmbedder` (function) packages/embeddings/src/onnx-embedder.ts, 2 files
- `EmbedRole` (type) packages/embeddings/src/embedder.ts, 1 file
- `ModelSpec` (interface) packages/embeddings/src/models.ts, 1 file

## packages/desktop/electron/main

Showing 60 of 1680, most imported first.

- `Ctx` (interface) packages/desktop/electron/main/services/context.ts, 149 files
- `statement` (function) packages/desktop/electron/main/db/statements.ts, 126 files
- `AppError` (class) packages/desktop/electron/main/services/context.ts, 54 files
- `nowMs` (function) packages/desktop/electron/main/services/context.ts, 41 files
- `rawAll` (function) packages/desktop/electron/main/services/sql-rows.ts, 19 files
- `SessionOpen` (interface) packages/desktop/electron/main/session/context.ts, 16 files
- `pluckGet` (function) packages/desktop/electron/main/services/sql-rows.ts, 16 files
- `positionAfterLast` (function) packages/desktop/electron/main/services/positions.ts, 16 files
- `isCalendarBlock` (function) packages/desktop/electron/main/services/calendar-blocks.ts, 13 files
- `readOrgFileRecords` (function) packages/desktop/electron/main/org-file-state.ts, 13 files
- `stripOrgLinks` (function) packages/desktop/electron/main/services/org-links.ts, 13 files
- `auditScope` (function) packages/desktop/electron/main/audit.ts, 12 files
- `blockLabel` (function) packages/desktop/electron/main/services/code-blocks.ts, 11 files
- `quoteIdent` (function) packages/desktop/electron/main/db/sql.ts, 11 files
- `readIndexZone` (function) packages/desktop/electron/main/org-file-state.ts, 11 files
- `BucketStore` (class) packages/desktop/electron/main/document/store.ts, 10 files
- `Loro` (type) packages/desktop/electron/main/document/loro.ts, 10 files
- `createBlock` (function) packages/desktop/electron/main/services/block-edits.ts, 10 files
- `fieldRowId` (function) packages/desktop/electron/main/services/tag-fields.ts, 10 files
- `getSearchQuery` (function) packages/desktop/electron/main/services/search-queries.ts, 10 files
- `readNames` (function) packages/desktop/electron/main/services/names.ts, 10 files
- `settleTrashHeld` (function) packages/desktop/electron/main/services/trash-held.ts, 10 files
- `DB_FILENAME` (const) packages/desktop/electron/main/db/index.ts, 9 files
- `DocumentFolder` (class) packages/desktop/electron/main/document/folder.ts, 9 files
- `WriteSteps` (interface) packages/desktop/electron/main/services/context.ts, 9 files
- `blobId` (function) packages/desktop/electron/main/org-file-state.ts, 9 files
- `buildAncestorPaths` (function) packages/desktop/electron/main/services/ancestor-paths.ts, 9 files
- `getBlockView` (function) packages/desktop/electron/main/services/views.ts, 9 files
- `lineageOf` (function) packages/desktop/electron/main/services/tag-lineage.ts, 9 files
- `reconcileLibraryFiling` (function) packages/desktop/electron/main/services/library-filing.ts, 9 files
- `syncTagTemplate` (function) packages/desktop/electron/main/services/tag-blocks.ts, 9 files
- `updateBlock` (function) packages/desktop/electron/main/services/block-edits.ts, 9 files
- `KeptList` (class) packages/desktop/electron/main/services/formula-columns.ts, 8 files
- `PreferenceStore` (interface) packages/desktop/electron/main/preferences.ts, 8 files
- `addPropertyValue` (function) packages/desktop/electron/main/services/block-properties.ts, 8 files
- `addTag` (function) packages/desktop/electron/main/services/tag-edits.ts, 8 files
- `blocksAtOrBelow` (function) packages/desktop/electron/main/services/tag-lineage.ts, 8 files
- `fieldCount` (function) packages/desktop/electron/main/services/node-places.ts, 8 files
- `fieldCountSql` (const) packages/desktop/electron/main/services/node-places.ts, 8 files
- `getTagContainer` (function) packages/desktop/electron/main/services/tag-blocks.ts, 8 files
- `notCode` (function) packages/desktop/electron/main/services/code-blocks.ts, 8 files
- `openDatabase` (function) packages/desktop/electron/main/db/index.ts, 8 files
- `restTriggers` (function) packages/desktop/electron/main/db/triggers.ts, 8 files
- `runSteps` (function) packages/desktop/electron/main/services/write-line.ts, 8 files
- `settleCalendarTags` (function) packages/desktop/electron/main/services/calendar-tags.ts, 8 files
- `trashBlock` (function) packages/desktop/electron/main/services/trash.ts, 8 files
- `BehindEntry` (interface) packages/desktop/electron/main/services/labels-behind.ts, 7 files
- `Cell` (type) packages/desktop/electron/main/services/formula-cells.ts, 7 files
- `OrgFileRecord` (interface) packages/desktop/electron/main/org-file-state.ts, 7 files
- `RowHash` (type) packages/desktop/electron/main/services/formula-columns.ts, 7 files
- `askAway` (function) packages/desktop/electron/main/workspace-folder.ts, 7 files
- `completeRows` (function) packages/desktop/electron/main/services/complete-rows.ts, 7 files
- `effectiveFieldIds` (function) packages/desktop/electron/main/services/tag-lineage.ts, 7 files
- `inFieldSql` (const) packages/desktop/electron/main/services/node-places.ts, 7 files
- `liveAmong` (function) packages/desktop/electron/main/services/library-filing.ts, 7 files
- `reconcileLibraryFilingOf` (function) packages/desktop/electron/main/services/library-filing.ts, 7 files
- `renderFolder` (function) packages/desktop/electron/main/org-sync/sync.ts, 7 files
- `soleLinkTarget` (function) packages/desktop/electron/main/services/canonical.ts, 7 files
- `toPlacement` (function) packages/desktop/electron/main/services/context.ts, 7 files
- `valueTargets` (function) packages/desktop/electron/main/services/library-filing.ts, 7 files

## packages/desktop/src

Showing 60 of 1918, most imported first.

- `localDataService` (const) packages/desktop/src/services/local-data-service.ts, 146 files
- `Button` (const) packages/desktop/src/components/buttons/Button.tsx, 55 files
- `Icon` (function) packages/desktop/src/components/Icon.tsx, 51 files
- `useDataVersion` (function) packages/desktop/src/contexts/DataVersion.tsx, 49 files
- `historyStore` (const) packages/desktop/src/services/history/history-store.ts, 47 files
- `useOutlinerContext` (function) packages/desktop/src/contexts/OutlinerContext.tsx, 41 files
- `useTopicVersion` (function) packages/desktop/src/contexts/DataVersion.tsx, 32 files
- `useNavigationContext` (function) packages/desktop/src/contexts/NavigationContext.tsx, 29 files
- `useShownCheck` (const) packages/desktop/src/lib/shown-check.ts, 27 files
- `useBlock` (function) packages/desktop/src/hooks/useBlock.ts, 22 files
- `serializeEditorDOM` (function) packages/desktop/src/lib/editor-dom.ts, 20 files
- `RANK` (const) packages/desktop/src/lib/visible-rows.ts, 18 files
- `ringRowBell` (function) packages/desktop/src/lib/row-bell.ts, 17 files
- `OutlineItem` (const) packages/desktop/src/components/OutlineItem.tsx, 16 files
- `TextInput` (const) packages/desktop/src/components/buttons/TextInput.tsx, 16 files
- `isModKey` (function) packages/desktop/src/lib/keys.ts, 16 files
- `EmptyState` (function) packages/desktop/src/components/EmptyState.tsx, 15 files
- `rawLocalDataService` (const) packages/desktop/src/services/local-data-service.ts, 15 files
- `getCursorOffset` (function) packages/desktop/src/lib/editor-dom.ts, 14 files
- `setCursorAt` (function) packages/desktop/src/lib/editor-dom.ts, 14 files
- `showToast` (function) packages/desktop/src/lib/toast.ts, 14 files
- `useCollapseContext` (function) packages/desktop/src/contexts/CollapseContext.tsx, 14 files
- `CollapsibleBody` (function) packages/desktop/src/components/CollapsibleBody.tsx, 13 files
- `SettingsGroup` (function) packages/desktop/src/components/settings/SettingsLayout.tsx, 13 files
- `SettingsRow` (function) packages/desktop/src/components/settings/SettingsLayout.tsx, 13 files
- `useShowBlocks` (function) packages/desktop/src/contexts/DataVersion.tsx, 13 files
- `useTopicVersions` (function) packages/desktop/src/contexts/DataVersion.tsx, 13 files
- `DataVersionContext` (const) packages/desktop/src/contexts/DataVersion.tsx, 12 files
- `SettingsPage` (function) packages/desktop/src/components/settings/SettingsLayout.tsx, 12 files
- `flushTextEdit` (function) packages/desktop/src/services/history/text-edit-coalesce.ts, 12 files
- `parseSoleLink` (function) packages/desktop/src/lib/render-links.ts, 12 files
- `setEditorContent` (function) packages/desktop/src/lib/editor-dom.ts, 12 files
- `OutlineItemProps` (interface) packages/desktop/src/components/outline-item/row-shared.tsx, 11 files
- `bridgeBump` (function) packages/desktop/src/services/data-version-bridge.ts, 11 files
- `useSelectionContext` (function) packages/desktop/src/contexts/SelectionContext.tsx, 11 files
- `ContextMenu` (function) packages/desktop/src/components/ContextMenu.tsx, 10 files
- `GraphRun` (type) packages/desktop/src/components/graph-view/run.ts, 10 files
- `GraphShape` (interface) packages/desktop/src/lib/held-graph.ts, 10 files
- `MOTION` (const) packages/desktop/src/lib/motion.ts, 10 files
- `RowsModel` (class) packages/desktop/src/lib/visible-rows.ts, 10 files
- `SPRING` (const) packages/desktop/src/lib/motion.ts, 10 files
- `Switch` (function) packages/desktop/src/components/buttons/Switch.tsx, 10 files
- `useChildren` (function) packages/desktop/src/hooks/useChildren.ts, 10 files
- `useRowShape` (function) packages/desktop/src/components/outline-item/useRowShape.tsx, 10 files
- `useWorkspaceSetting` (function) packages/desktop/src/lib/workspace-settings.ts, 10 files
- `AppView` (type) packages/desktop/src/contexts/NavigationContext.tsx, 9 files
- `ExpansionDepthBoundary` (function) packages/desktop/src/contexts/ExpansionDepthContext.tsx, 9 files
- `PROPERTY_DEFINITIONS_TOPIC` (const) packages/desktop/src/services/data-version-bridge.ts, 9 files
- `PickerItem` (interface) packages/desktop/src/components/picker/PickerPopover.tsx, 9 files
- `PickerPopover` (function) packages/desktop/src/components/picker/PickerPopover.tsx, 9 files
- `SETTINGS` (const) packages/desktop/src/lib/settings-catalog.ts, 9 files
- `TagChip` (function) packages/desktop/src/components/TagChip.tsx, 9 files
- `TagName` (function) packages/desktop/src/components/TagName.tsx, 9 files
- `historyScope` (function) packages/desktop/src/lib/history-scope.ts, 9 files
- `tagTintVar` (function) packages/desktop/src/lib/tag-tint.ts, 9 files
- `typeHeldKeysInto` (function) packages/desktop/src/lib/held-keys.ts, 9 files
- `useRowStructure` (function) packages/desktop/src/components/outline-item/useRowStructure.tsx, 9 files
- `ConfirmDialog` (function) packages/desktop/src/components/ConfirmDialog.tsx, 8 files
- `PaletteAction` (interface) packages/desktop/src/lib/actions.ts, 8 files
- `changeWorkspaceSettings` (function) packages/desktop/src/lib/workspace-settings.ts, 8 files

## packages/site

Showing 15 of 34, most imported first.

- `Cms` (interface) packages/site/src/lib/cms-types.ts, 3 files
- `Page` (interface) packages/site/src/lib/cms-types.ts, 3 files
- `Block` (type) packages/site/src/lib/cms-types.ts, 2 files
- `Piece` (type) packages/site/src/lib/cms-types.ts, 2 files
- `SITE_NAME` (const) packages/site/site.config.ts, 2 files
- `strings` (const) packages/site/src/strings.ts, 2 files
- `BACKLOG_REPO` (const) packages/site/site.config.ts, 1 file
- `BASE_PATH` (const) packages/site/site.config.ts, 1 file
- `BacklogFacts` (type) packages/site/scripts/facts.ts, 1 file
- `BacklogIssue` (interface) packages/site/scripts/facts.ts, 1 file
- `CMS_NODE_ID` (const) packages/site/site.config.ts, 1 file
- `Facts` (interface) packages/site/scripts/facts.ts, 1 file
- `Glyph` (type) packages/site/src/lib/glyphs.ts, 1 file
- `INSERT_NAMES` (const) packages/site/src/inserts/names.ts, 1 file
- `InsertName` (type) packages/site/src/inserts/names.ts, 1 file
