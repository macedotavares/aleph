# Repo map

The most-imported exported symbols of each area, so a session finds what exists before writing it again.
Generated: `pnpm repo-map` writes this file from the source, and the commit hook refreshes it; do not edit it by hand.
A number is the count of source files that import the symbol, chasing `export *` and named re-exports, plus the files that use it as `ns.name` through `import * as ns`.
Not counted: tests, a default import, a dynamic `import()` and the `.astro` files, which are not read. A symbol nobody imports is left out.
For signatures, run `pnpm find-similar <words>` (by name, by signature, or `--like <file>`).
For what a folder is for and what it must not import, read the folder's `README.md`.

## packages/shared

Showing 50 of 1289, most imported first.

- `present` (function) packages/shared/src/present.ts, 292 files
- `now` (function) packages/shared/src/clock.ts, 144 files
- `BlockWithPlacement` (interface) packages/shared/src/types/block.ts, 116 files
- `LIBRARY_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 97 files
- `TAGS_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 88 files
- `PublicKeyHex` (type) packages/shared/src/types/identity.ts, 85 files
- `DAYS_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 58 files
- `PROPERTIES_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 48 files
- `FAVORITES_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 46 files
- `CODE_KIND` (const) packages/shared/src/types/block.ts, 44 files
- `Block` (interface) packages/shared/src/types/block.ts, 39 files
- `FORMULA_KIND` (const) packages/shared/src/types/block.ts, 39 files
- `newBlockId` (function) packages/shared/src/block-id.ts, 35 files
- `DeviceRemoval` (type) packages/shared/src/types/identity.ts, 34 files
- `PrimitiveType` (type) packages/shared/src/types/block.ts, 33 files
- `contentToPlainText` (function) packages/shared/src/row-text.ts, 32 files
- `FIELDS_KIND` (const) packages/shared/src/types/block.ts, 31 files
- `ROOT_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 31 files
- `nowDate` (function) packages/shared/src/clock.ts, 31 files
- `BlockView` (interface) packages/shared/src/types/view.ts, 29 files
- `SearchQuery` (interface) packages/shared/src/types/search.ts, 29 files
- `ANCHOR_BLOCK_IDS` (const) packages/shared/src/constants/index.ts, 28 files
- `BlockKind` (type) packages/shared/src/types/block.ts, 28 files
- `FormulaValue` (type) packages/shared/src/types/formula.ts, 28 files
- `FormulaOptions` (interface) packages/shared/src/types/formula.ts, 27 files
- `KeptFormula` (type) packages/shared/src/types/formula.ts, 27 files
- `SignedProfile` (interface) packages/shared/src/types/published.ts, 27 files
- `displayTagName` (function) packages/shared/src/tag-name.ts, 27 files
- `formatOrgLink` (function) packages/shared/src/org-label.ts, 26 files
- `Placement` (interface) packages/shared/src/types/block.ts, 24 files
- `SignerProof` (interface) packages/shared/src/types/identity.ts, 24 files
- `TEMPLATE_KIND` (const) packages/shared/src/types/block.ts, 23 files
- `TaskState` (type) packages/shared/src/types/block.ts, 23 files
- `PropertyDefinition` (interface) packages/shared/src/types/block.ts, 22 files
- `ChangeSet` (interface) packages/shared/src/types/change-set.ts, 21 files
- `HOME_BLOCK_ID` (const) packages/shared/src/constants/index.ts, 21 files
- `ReferenceEntry` (interface) packages/shared/src/types/block.ts, 20 files
- `AncestorEntry` (interface) packages/shared/src/types/ancestor.ts, 18 files
- `BlockProperty` (interface) packages/shared/src/types/block.ts, 18 files
- `MONTH_NAMES` (const) packages/shared/src/day-label.ts, 18 files
- `RemoteReference` (interface) packages/shared/src/types/remote.ts, 17 files
- `labelOf` (function) packages/shared/src/row-text.ts, 17 files
- `timeOf` (function) packages/shared/src/stamp.ts, 17 files
- `OPTIONS_KIND` (const) packages/shared/src/types/block.ts, 16 files
- `ValuesMode` (type) packages/shared/src/types/block.ts, 16 files
- `DocumentEntry` (interface) packages/shared/src/document.ts, 15 files
- `ERRORS` (const) packages/shared/src/formula/values.ts, 15 files
- `QUOTE_KIND` (const) packages/shared/src/types/block.ts, 15 files
- `SharedNodeDetails` (interface) packages/shared/src/types/shared-node.ts, 15 files
- `calendarLabel` (function) packages/shared/src/calendar-names.ts, 15 files

## packages/look

Showing 7 of 7, most imported first.

- `GLYPHS` (const) packages/look/src/glyphs.ts, 3 files
- `GlyphName` (type) packages/look/src/glyphs.ts, 2 files
- `Shape` (type) packages/look/src/glyphs.ts, 2 files
- `TAG_BOX` (const) packages/look/src/glyphs.ts, 2 files
- `CHECK` (const) packages/look/src/glyphs.ts, 1 file
- `CHEVRON` (const) packages/look/src/glyphs.ts, 1 file
- `GLOBE` (const) packages/look/src/glyphs.ts, 1 file

## packages/org

Showing 40 of 146, most imported first.

- `SHARED_BLOCK_ID` (const) packages/org/src/types.ts, 29 files
- `flattenOrgLabel` (const) packages/org/src/links.ts, 22 files
- `namedByLayout` (function) packages/org/src/folder.ts, 12 files
- `HOME_FILE` (const) packages/org/src/folder.ts, 11 files
- `OrgBlock` (interface) packages/org/src/types.ts, 11 files
- `joinFolder` (function) packages/org/src/folder.ts, 11 files
- `ANCHOR_IDS` (const) packages/org/src/types.ts, 10 files
- `indexToKey` (function) packages/org/src/position.ts, 9 files
- `parsePlacementLine` (function) packages/org/src/links.ts, 8 files
- `ANCHOR_FILE` (const) packages/org/src/folder.ts, 6 files
- `SerializeData` (interface) packages/org/src/serialize-types.ts, 6 files
- `parse` (function) packages/org/src/parse.ts, 6 files
- `LIBRARY_DIR` (const) packages/org/src/folder.ts, 5 files
- `normalizeNote` (function) packages/org/src/note.ts, 5 files
- `parseSolePlacementHeading` (function) packages/org/src/links.ts, 5 files
- `yearFile` (function) packages/org/src/folder.ts, 5 files
- `CALENDAR_DIR` (const) packages/org/src/folder.ts, 4 files
- `FragmentNode` (interface) packages/org/src/fragment.ts, 4 files
- `PROPERTIES_KIND` (const) packages/org/src/types.ts, 4 files
- `PartRead` (interface) packages/org/src/part.ts, 4 files
- `PropertyDef` (interface) packages/org/src/serialize-types.ts, 4 files
- `buildPropertySlugIndex` (function) packages/org/src/slugify.ts, 4 files
- `createdOfId` (function) packages/org/src/timestamp.ts, 4 files
- `extractInlineLinks` (function) packages/org/src/property-values.ts, 4 files
- `plainOrgBlock` (function) packages/org/src/types.ts, 4 files
- `scanSections` (function) packages/org/src/sections.ts, 4 files
- `sharedFile` (function) packages/org/src/folder.ts, 4 files
- `startsSharedFile` (function) packages/org/src/folder.ts, 4 files
- `HeadingCut` (class) packages/org/src/cut.ts, 3 files
- `HeldRows` (type) packages/org/src/serialize-types.ts, 3 files
- `HeldRun` (interface) packages/org/src/serialize-types.ts, 3 files
- `VALUE_HEADING_KIND` (const) packages/org/src/types.ts, 3 files
- `drawerId` (function) packages/org/src/drawer-id.ts, 3 files
- `escapeOrgLabel` (const) packages/org/src/links.ts, 3 files
- `formatOrgTimestamp` (function) packages/org/src/timestamp.ts, 3 files
- `headingHash` (function) packages/org/src/heading-line.ts, 3 files
- `headingLevel` (function) packages/org/src/drawer-id.ts, 3 files
- `libraryFile` (function) packages/org/src/folder.ts, 3 files
- `monthFile` (function) packages/org/src/folder.ts, 3 files
- `parseFragment` (function) packages/org/src/fragment.ts, 3 files

## packages/identity

Showing 25 of 134, most imported first.

- `canonicalJson` (function) packages/identity/src/canonical-json.ts, 14 files
- `isPublicKey` (function) packages/identity/src/shapes.ts, 11 files
- `publicKeyOf` (function) packages/identity/src/keys.ts, 11 files
- `checkSignedProfile` (function) packages/identity/src/profile.ts, 8 files
- `isRecord` (function) packages/identity/src/shapes.ts, 8 files
- `signAs` (function) packages/identity/src/statements.ts, 8 files
- `signingBytes` (function) packages/identity/src/shapes.ts, 8 files
- `laterProfile` (function) packages/identity/src/profile.ts, 7 files
- `verifyStatement` (function) packages/identity/src/statements.ts, 6 files
- `Secret` (class) packages/identity/src/secret.ts, 5 files
- `digestOf` (function) packages/identity/src/shapes.ts, 5 files
- `signBytes` (function) packages/identity/src/keys.ts, 5 files
- `checkSigned` (function) packages/identity/src/statements.ts, 4 files
- `makeDeviceStatement` (function) packages/identity/src/statements.ts, 4 files
- `makeProfile` (function) packages/identity/src/profile.ts, 4 files
- `publishedBlock` (function) packages/identity/src/signed-block.ts, 4 files
- `requestWordOf` (function) packages/identity/src/recovery.ts, 4 files
- `roleOf` (function) packages/identity/src/shared-node.ts, 4 files
- `signProfile` (function) packages/identity/src/profile.ts, 4 files
- `AuthoredKind` (interface) packages/identity/src/acts-for.ts, 3 files
- `PURPOSES` (const) packages/identity/src/shapes.ts, 3 files
- `PartyName` (type) packages/identity/src/vector-parties.ts, 3 files
- `SEED_BYTES` (const) packages/identity/src/keys.ts, 3 files
- `VectorParty` (interface) packages/identity/src/vector-check.ts, 3 files
- `at` (const) packages/identity/src/vector-parties.ts, 3 files

## packages/api

Showing 15 of 89, most imported first.

- `accept` (const) packages/api/src/services/result.ts, 9 files
- `ServiceResult` (type) packages/api/src/services/result.ts, 8 files
- `Html` (class) packages/api/src/pages/html.ts, 6 files
- `Store` (type) packages/api/src/db/store.ts, 6 files
- `documentIn` (const) packages/api/src/services/documents.ts, 6 files
- `html` (function) packages/api/src/pages/html.ts, 6 files
- `RouteRequest` (interface) packages/api/src/routers/types.ts, 5 files
- `Services` (interface) packages/api/src/routers/types.ts, 5 files
- `refuse` (const) packages/api/src/services/result.ts, 5 files
- `InstanceSettings` (interface) packages/api/src/services/settings.ts, 4 files
- `Signers` (type) packages/api/src/services/signers.ts, 4 files
- `InstanceConfig` (interface) packages/api/src/config.ts, 3 files
- `PageAnswer` (interface) packages/api/src/http/respond.ts, 3 files
- `aheadOfClock` (const) packages/api/src/services/documents.ts, 3 files
- `boxHtml` (function) packages/api/src/pages/glyph.ts, 3 files

## packages/relay

Showing 15 of 37, most imported first.

- `RelayConfig` (interface) packages/relay/src/config.ts, 3 files
- `RelayStore` (type) packages/relay/src/store.ts, 3 files
- `RoomContext` (interface) packages/relay/src/rooms.ts, 2 files
- `attachRelay` (function) packages/relay/src/server.ts, 2 files
- `openRelayStore` (function) packages/relay/src/store.ts, 2 files
- `relayAddressOf` (const) packages/relay/src/config.ts, 2 files
- `workspaceHolding` (function) packages/relay/src/data-folder.ts, 2 files
- `BASELINE_SCHEMA` (const) packages/relay/src/db/schema.ts, 1 file
- `BASELINE_VERSION` (const) packages/relay/src/db/schema.ts, 1 file
- `Caller` (interface) packages/relay/src/rooms.ts, 1 file
- `Hub` (interface) packages/relay/src/session.ts, 1 file
- `Line` (interface) packages/relay/src/session.ts, 1 file
- `Refusal` (interface) packages/relay/src/rooms.ts, 1 file
- `RelayInstance` (interface) packages/relay/src/rooms.ts, 1 file
- `RoomRow` (interface) packages/relay/src/store.ts, 1 file

## packages/embeddings

Showing 5 of 5, most imported first.

- `APP_MODEL` (const) packages/embeddings/src/models.ts, 6 files
- `createOnnxEmbedder` (function) packages/embeddings/src/onnx-embedder.ts, 3 files
- `Embedder` (interface) packages/embeddings/src/embedder.ts, 2 files
- `EmbedRole` (type) packages/embeddings/src/embedder.ts, 1 file
- `ModelSpec` (interface) packages/embeddings/src/models.ts, 1 file

## packages/export

Showing 10 of 10, most imported first.

- `DocBlock` (type) packages/export/src/types.ts, 3 files
- `ExportDocument` (interface) packages/export/src/types.ts, 3 files
- `InlineRun` (interface) packages/export/src/types.ts, 3 files
- `ExportNode` (interface) packages/export/src/types.ts, 2 files
- `ExportRow` (interface) packages/export/src/types.ts, 2 files
- `RunMark` (type) packages/export/src/types.ts, 2 files
- `Numbered` (interface) packages/export/src/types.ts, 1 file
- `readDocument` (function) packages/export/src/read.ts, 1 file
- `toDocx` (function) packages/export/src/word.ts, 1 file
- `toMarkdown` (function) packages/export/src/markdown.ts, 1 file

## packages/desktop/electron/main

Showing 60 of 2500, most imported first.

- `statement` (function) packages/desktop/electron/main/db/statements.ts, 190 files
- `Ctx` (interface) packages/desktop/electron/main/services/context.ts, 187 files
- `AppError` (class) packages/desktop/electron/main/services/context.ts, 68 files
- `assertNotShared` (function) packages/desktop/electron/main/services/shared-guard.ts, 21 files
- `SessionOpen` (interface) packages/desktop/electron/main/session/context.ts, 19 files
- `rawAll` (function) packages/desktop/electron/main/services/sql-rows.ts, 19 files
- `positionAfterLast` (function) packages/desktop/electron/main/services/positions.ts, 18 files
- `BucketStore` (class) packages/desktop/electron/main/document/store.ts, 17 files
- `isCalendarBlock` (function) packages/desktop/electron/main/services/calendar-blocks.ts, 16 files
- `pluckGet` (function) packages/desktop/electron/main/services/sql-rows.ts, 16 files
- `stripOrgLinks` (function) packages/desktop/electron/main/services/org-links.ts, 15 files
- `auditScope` (function) packages/desktop/electron/main/audit.ts, 14 files
- `quoteIdent` (function) packages/desktop/electron/main/db/sql.ts, 14 files
- `readOrgFileRecords` (function) packages/desktop/electron/main/org-file-state.ts, 14 files
- `DocumentFolder` (class) packages/desktop/electron/main/document/folder.ts, 13 files
- `Loro` (type) packages/desktop/electron/main/document/loro.ts, 13 files
- `blockLabel` (function) packages/desktop/electron/main/services/code-blocks.ts, 13 files
- `readIndexZone` (function) packages/desktop/electron/main/org-file-state.ts, 12 files
- `updateBlock` (function) packages/desktop/electron/main/services/block-edits.ts, 12 files
- `Cell` (type) packages/desktop/electron/main/services/formula-cells.ts, 11 files
- `DB_FILENAME` (const) packages/desktop/electron/main/db/index.ts, 11 files
- `KeptList` (class) packages/desktop/electron/main/services/formula-columns.ts, 11 files
- `WriteSteps` (interface) packages/desktop/electron/main/services/context.ts, 11 files
- `createBlock` (function) packages/desktop/electron/main/services/block-edits.ts, 11 files
- `getBlockView` (function) packages/desktop/electron/main/services/views.ts, 11 files
- `readNames` (function) packages/desktop/electron/main/services/names.ts, 11 files
- `reconcileLibraryFiling` (function) packages/desktop/electron/main/services/library-filing.ts, 11 files
- `runSteps` (function) packages/desktop/electron/main/services/write-line.ts, 11 files
- `trashBlock` (function) packages/desktop/electron/main/services/trash.ts, 11 files
- `LiveNode` (class) packages/desktop/electron/main/sharing/node.ts, 10 files
- `blobId` (function) packages/desktop/electron/main/org-file-state.ts, 10 files
- `fieldRowId` (function) packages/desktop/electron/main/services/tag-fields.ts, 10 files
- `getSearchQuery` (function) packages/desktop/electron/main/services/search-queries.ts, 10 files
- `inLine` (function) packages/desktop/electron/main/services/write-line.ts, 10 files
- `settleTrashHeld` (function) packages/desktop/electron/main/services/trash-held.ts, 10 files
- `BehindEntry` (interface) packages/desktop/electron/main/services/labels-behind.ts, 9 files
- `Context` (interface) packages/desktop/electron/main/identity/context.ts, 9 files
- `OrgFileRecord` (interface) packages/desktop/electron/main/org-file-state.ts, 9 files
- `PreferenceStore` (interface) packages/desktop/electron/main/preferences.ts, 9 files
- `RowHash` (type) packages/desktop/electron/main/services/formula-columns.ts, 9 files
- `askAway` (function) packages/desktop/electron/main/workspace-folder.ts, 9 files
- `buildAncestorPaths` (function) packages/desktop/electron/main/services/ancestor-paths.ts, 9 files
- `effectiveFieldIds` (function) packages/desktop/electron/main/services/tag-lineage.ts, 9 files
- `fieldCount` (function) packages/desktop/electron/main/services/node-places.ts, 9 files
- `firstLiveFieldHolder` (function) packages/desktop/electron/main/services/node-places.ts, 9 files
- `lineageOf` (function) packages/desktop/electron/main/services/tag-lineage.ts, 9 files
- `liveAmong` (function) packages/desktop/electron/main/services/library-filing.ts, 9 files
- `notCode` (function) packages/desktop/electron/main/services/code-blocks.ts, 9 files
- `restTriggers` (function) packages/desktop/electron/main/db/triggers.ts, 9 files
- `syncTagTemplate` (function) packages/desktop/electron/main/services/tag-blocks.ts, 9 files
- `Actor` (interface) packages/desktop/electron/main/identity/actor.ts, 8 files
- `PublishClient` (type) packages/desktop/electron/main/published/client.ts, 8 files
- `SETTINGS_DIR` (const) packages/desktop/electron/main/workspace-settings.ts, 8 files
- `WorkspaceJobs` (interface) packages/desktop/electron/main/workspace-jobs.ts, 8 files
- `addPropertyValue` (function) packages/desktop/electron/main/services/block-properties.ts, 8 files
- `addTag` (function) packages/desktop/electron/main/services/tag-edits.ts, 8 files
- `blocksAtOrBelow` (function) packages/desktop/electron/main/services/tag-lineage.ts, 8 files
- `fieldCountSql` (const) packages/desktop/electron/main/services/node-places.ts, 8 files
- `getTagContainer` (function) packages/desktop/electron/main/services/tag-blocks.ts, 8 files
- `inFieldSql` (const) packages/desktop/electron/main/services/node-places.ts, 8 files

## packages/desktop/src

Showing 60 of 2633, most imported first.

- `localDataService` (const) packages/desktop/src/services/local-data-service.ts, 162 files
- `Button` (const) packages/desktop/src/components/buttons/Button.tsx, 77 files
- `Icon` (function) packages/desktop/src/components/Icon.tsx, 64 files
- `useDataVersion` (function) packages/desktop/src/contexts/DataVersion.tsx, 55 files
- `historyStore` (const) packages/desktop/src/services/history/history-store.ts, 54 files
- `useOutlinerContext` (function) packages/desktop/src/contexts/OutlinerContext.tsx, 45 files
- `useNavigationContext` (function) packages/desktop/src/contexts/NavigationContext.tsx, 41 files
- `useTopicVersion` (function) packages/desktop/src/contexts/DataVersion.tsx, 35 files
- `showToast` (function) packages/desktop/src/lib/toast.ts, 34 files
- `useShownCheck` (const) packages/desktop/src/lib/shown-check.ts, 29 files
- `serializeEditorDOM` (function) packages/desktop/src/lib/editor-dom.ts, 26 files
- `useBlock` (function) packages/desktop/src/hooks/useBlock.ts, 26 files
- `TextInput` (const) packages/desktop/src/components/buttons/TextInput.tsx, 23 files
- `RANK` (const) packages/desktop/src/lib/visible-rows.ts, 21 files
- `ConfirmDialog` (function) packages/desktop/src/components/ConfirmDialog.tsx, 20 files
- `ringRowBell` (function) packages/desktop/src/lib/row-bell.ts, 20 files
- `OutlineItem` (const) packages/desktop/src/components/OutlineItem.tsx, 19 files
- `useCollapseContext` (function) packages/desktop/src/contexts/CollapseContext.tsx, 19 files
- `EmptyState` (function) packages/desktop/src/components/EmptyState.tsx, 18 files
- `SettingsRow` (function) packages/desktop/src/components/settings/SettingsLayout.tsx, 18 files
- `isModKey` (function) packages/desktop/src/lib/keys.ts, 18 files
- `SettingsGroup` (function) packages/desktop/src/components/settings/SettingsLayout.tsx, 17 files
- `setEditorContent` (function) packages/desktop/src/lib/editor-dom.ts, 17 files
- `flushTextEdit` (function) packages/desktop/src/services/history/text-edit-coalesce.ts, 16 files
- `rawLocalDataService` (const) packages/desktop/src/services/local-data-service.ts, 16 files
- `setCursorAt` (function) packages/desktop/src/lib/editor-dom.ts, 16 files
- `useTopicVersions` (function) packages/desktop/src/contexts/DataVersion.tsx, 16 files
- `CollapsibleBody` (function) packages/desktop/src/components/CollapsibleBody.tsx, 15 files
- `DataVersionContext` (const) packages/desktop/src/contexts/DataVersion.tsx, 15 files
- `getCursorOffset` (function) packages/desktop/src/lib/editor-dom.ts, 15 files
- `useHoldReveal` (function) packages/desktop/src/contexts/RevealGate.tsx, 15 files
- `OutlineItemProps` (interface) packages/desktop/src/components/outline-item/row-shared.tsx, 14 files
- `SettingsPage` (function) packages/desktop/src/components/settings/SettingsLayout.tsx, 14 files
- `historyScope` (function) packages/desktop/src/lib/history-scope.ts, 14 files
- `useShowBlocks` (function) packages/desktop/src/contexts/DataVersion.tsx, 14 files
- `GraphRun` (type) packages/desktop/src/components/graph-view/run.ts, 13 files
- `MOTION` (const) packages/desktop/src/lib/motion.ts, 13 files
- `AppView` (type) packages/desktop/src/contexts/NavigationContext.tsx, 12 files
- `ContextMenu` (function) packages/desktop/src/components/ContextMenu.tsx, 12 files
- `PickerItem` (interface) packages/desktop/src/components/picker/PickerPopover.tsx, 12 files
- `PickerPopover` (function) packages/desktop/src/components/picker/PickerPopover.tsx, 12 files
- `SPRING` (const) packages/desktop/src/lib/motion.ts, 12 files
- `Switch` (function) packages/desktop/src/components/buttons/Switch.tsx, 12 files
- `createRowAt` (function) packages/desktop/src/lib/new-row.ts, 12 files
- `parseSoleLink` (function) packages/desktop/src/lib/render-links.ts, 12 files
- `useProvideActions` (function) packages/desktop/src/lib/action-registry.ts, 12 files
- `useWritingMode` (function) packages/desktop/src/contexts/WritingModeContext.tsx, 12 files
- `windowSharedNodes` (function) packages/desktop/src/services/shared-nodes.ts, 12 files
- `ExpansionDepthBoundary` (function) packages/desktop/src/contexts/ExpansionDepthContext.tsx, 11 files
- `PROPERTY_DEFINITIONS_TOPIC` (const) packages/desktop/src/services/data-version-bridge.ts, 11 files
- `SETTINGS` (const) packages/desktop/src/lib/settings-catalog.ts, 11 files
- `bridgeBump` (function) packages/desktop/src/services/data-version-bridge.ts, 11 files
- `invoke` (function) packages/desktop/src/lib/ipc.ts, 11 files
- `useChildren` (function) packages/desktop/src/hooks/useChildren.ts, 11 files
- `useSelectionContext` (function) packages/desktop/src/contexts/SelectionContext.tsx, 11 files
- `GraphShape` (interface) packages/desktop/src/lib/held-graph.ts, 10 files
- `OutlinerShell` (function) packages/desktop/src/components/outliner/OutlinerShell.tsx, 10 files
- `RowsModel` (class) packages/desktop/src/lib/visible-rows.ts, 10 files
- `SegmentedControl` (function) packages/desktop/src/components/buttons/SegmentedControl.tsx, 10 files
- `TagChip` (function) packages/desktop/src/components/TagChip.tsx, 10 files
