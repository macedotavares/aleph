import type { ClearedTemplateMark, Clipping, InverseRelation, KeepTrailRequest, KeptTrail, RelatedBlocks, ReplacedTag, ReplaceTrailPathRequest, ReplacedTrailPath, TrailAnswer, TrailRecord, WorkspaceReload } from '@aleph/shared'
import type {
  CaptureDraft,
  HiddenBlockField,
  NodeVersion,
  OpenedVersion,
  RestoreReceipt,
  ActivityReport,
  CalendarDay,
  FileNode,
  RelabelReceipt,
  RenamedAsset,
  TaggedBlock,
  AssetStorageStats,
  SetTagTaskResult,
  TagTaskInfo,
  TagTaskSetting,
  TaskBoxChange,
  TaskFieldSnapshot,
  RepeatReceipt,
  TrashEntry,
  TrashProgress,
  TaskStateChange,
  InheritedTagField,
  SetTagExtendsResult,
  TagExtends,
  AddedTag,
  PropertyValueCount,
  PromotedAdhocKey,
  FieldCandidates,
  AddedTagSlotRow,
  SettledTagChild,
  TagContainerKind,
  Block,
  BlockKind,
  BlockProperty,
  FieldAddress,
  BlockReferences,
  BlockTag,
  BlockWithPlacement,
  NodeNames,
  SemanticStatus,
  CalendarPath,
  GraphData,
  GraphMembership,
  GraphPosition,
  Placement,
  PropertyDefinition,
  PropertyDefinitionPatch,
  PropertyValue,
  ReferenceEntry,
  SearchQuery,
  BlockView,
  TagColor,
  NamedTag,
  ClippingsTag,
  SidebarSettings,
  TagSchemaProperty,
  TagUsage,
  DeletedTag,
  BoundFieldRow,
  MissingRequiredProp,
  UnlinkedMentions,
  DeletedRendering,
  DissolvedLibraryNode,
  LibraryNodeUsage,
  TaskState,
  SavedAsset,
  CopyRowsRequest,
  CopiedRows,
  PasteRowsRequest,
  PastedRows,
  PasteReceipt,
  DuplicateRowsRequest,
  DateRepeatChange,
} from '@aleph/shared'
import { LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import * as ipc from '../lib/ipc.js'
import { RELOADED_TEXT_EVENT, serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'
import { GRAPH_CHANGED_TOPIC, GRAPH_SETTLED_TOPIC, PROPERTY_DEFINITIONS_TOPIC, bridgeBump } from './data-version-bridge.js'
import { announceTagAdded } from './tag-added-signal.js'

/**
 * Tell `PropertyDefinitionsContext` that the set of definitions may have
 * changed. Done here, once, so no caller can create a definition and forget
 * — that is how a row added under Properties kept a stale role.
 */
async function touchesDefinitions<T>(call: Promise<T>): Promise<T> {
  const result = await call
  bridgeBump([PROPERTY_DEFINITIONS_TOPIC])
  return result
}

/**
 * The Library files itself (O7, `library-filing.ts`): tagging, a second
 * place, a delete or a trash can add or remove a Library row, or turn one
 * into an orphan. Bumped here so a mounted Library follows without a reload.
 */
async function touchesLibrary<T>(call: Promise<T>, blockId?: string): Promise<T> {
  const result = await call
  // Lazy: the Library's list is fetched only where it is on screen. Fetched
  // regardless, every move read its 700 rows and their rows four levels
  // down, and fifteen rows nested took two seconds (2026-10-10).
  bridgeBump(blockId === undefined ? [`children:${LIBRARY_BLOCK_ID}`] : [`children:${LIBRARY_BLOCK_ID}`, `block:${blockId}`], { lazy: true })
  return result
}

/**
 * Every rendering of a block reads its tags on `tags:<id>`. Bumped here, so
 * a tag added or removed in one place (a search result, the menu, undo)
 * shows in the others. It was the caller's job, and `useTags` bumped only
 * its own neighbours, so another rendering kept a removed tag.
 */
async function touchesTags<T>(call: Promise<T>, blockId: string): Promise<T> {
  const result = await call
  bridgeBump([`tags:${blockId}`])
  return result
}

/** Tells the views showing `blockId` that `tag` landed, for the tag wave. */
async function announcesTag<T>(call: Promise<T>, blockId: string, tag: string): Promise<T> {
  const result = await call
  announceTagAdded(blockId, tag)
  return result
}

// Interface — hooks program against this, never against ipc.ts directly.
export interface LocalDataService {
  getBlock(id: string): Promise<Block>
  /** Link the first of the target's names the row holds, as written. */
  linkUnlinkedMention(sourceBlockId: string, targetBlockId: string): Promise<Block>
  createBlock(
    content: string,
    blockType: string | null,
    parentId: string | null,
    position: string,
  ): Promise<BlockWithPlacement>
  /**
   * `labelsLater`: a typing save, whose rename the labels follow once the
   * edit ends, at `settleLabels` (docs/plans/other-names.md). `keepLabels`:
   * undo's write, which puts the labels back itself (`restoreLabels`).
   */
  updateBlock(id: string, content: string, blockType: string | null, opts?: { labelsLater?: boolean; keepLabels?: boolean }): Promise<Block>
  /** The edit of `id`'s text ended: the labels its typing deferred follow. Returns what changed. */
  settleLabels(id: string): Promise<RelabelReceipt | null>
  /** What the last write of `id`'s text relabelled, taken once (docs/plans/clones-pills-links.md). */
  takeRelabelReceipt(id: string): Promise<RelabelReceipt | null>
  /** Put back what a rename's relabel changed. */
  restoreLabels(receipt: RelabelReceipt): Promise<void>
  /** Whether the block may have other names: not a tag, a field, a day or a block with no place. */
  mayHaveOtherNames(id: string): Promise<boolean>
  /**
   * Set the node's other names; `renamed` pairs a name with what it became,
   * and the labels that said it follow. Returns the names kept.
   */
  setOtherNames(id: string, names: string[], renamed: Array<{ from: string; to: string }>): Promise<string[]>
  /** One of its other names becomes its text, and the text an other name. No label changes. */
  makeMainName(id: string, name: string): Promise<NodeNames>
  /** Its text and other names at once, relabelling nothing: undo of Make main. */
  restoreNames(id: string, content: string, names: string[]): Promise<NodeNames>
  getChildren(parentId: string | null): Promise<BlockWithPlacement[]>
  /** One block's row under `parentId`, as its children list it, without listing them; null if it has no place there. */
  getChildUnder(parentId: string, blockId: string): Promise<BlockWithPlacement | null>
  /** Several parents' children in one round trip, in the order asked. */
  getChildrenOf(parentIds: (string | null)[]): Promise<BlockWithPlacement[][]>
  /** Which of `placementIds` sit in the page of `rootId`, rows on screen or not. */
  placementsUnder(rootId: string, placementIds: string[]): Promise<string[]>
  /** How many rows opening `blockIds` shows: their children and field values (the expansion guard). */
  countRowsUnder(blockIds: string[]): Promise<number>
  createPlacement(
    blockId: string,
    parentId: string | null,
    position: string,
    isReference?: boolean,
  ): Promise<Placement>
  movePlacement(
    placementId: string,
    newParentId: string | null,
    newPosition: string,
    /** Only history replay sets this; see `movePlacement` in the main process. */
    undoingPromotion?: boolean,
    /** Only history replay sets this: undo of a move out of the Library. */
    restoringLibrary?: boolean,
  ): Promise<Placement>
  getBlockReferences(
    blockId: string,
    mentionsLimit: number, mentionsOffset: number,
    clonesLimit: number, clonesOffset: number,
    propertyLimit: number, propertyOffset: number,
    currentParentId: string | null,
  ): Promise<BlockReferences>
  getUnlinkedMentions(blockId: string, limit: number, offset: number): Promise<UnlinkedMentions>
  convertToClone(
    containerPlacementId: string,
    referencedBlockId: string,
    /** A reference placement unless false; the undo of a wrapper says which the place was. */
    asReference?: boolean,
  ): Promise<BlockWithPlacement>
  reifyPlacementToWrapper(placementId: string): Promise<BlockWithPlacement>
  getBlockTags(blockId: string): Promise<BlockTag[]>
  addTag(blockId: string, tag: string): Promise<AddedTag>
  removeTag(blockId: string, tag: string): Promise<TaskBoxChange[]>
  renameTag(oldName: string, newName: string): Promise<void>
  /** Every live tag's colour (docs/plans/tag-colours.md). */
  listTagColors(): Promise<TagColor[]>
  /** The tag a tag's blocks' new children take, or null. */
  getTagChildTag(tagId: string): Promise<NamedTag | null>
  setTagChildTag(tagId: string, childId: string | null): Promise<void>
  /** The tag every new clipping takes (Settings › PDFs), or null. */
  getClippingsTag(): Promise<ClippingsTag | null>
  setClippingsTag(tagId: string | null): Promise<void>
  /** An event for the activity log. */
  recordActivityEvent(report: ActivityReport): Promise<void>
  /** Settings › Storage › Record activity. */
  getRecordActivity(): Promise<boolean>
  setRecordActivity(on: boolean): Promise<void>
  /** The last `limit` distinct nodes opened, the latest first (the sidebar's Recent). */
  listRecentNodes(limit: number): Promise<BlockWithPlacement[]>
  getSidebarSettings(): Promise<SidebarSettings>
  setSidebarSettings(settings: SidebarSettings): Promise<SidebarSettings>
  /** A node's versions, newest first (H2). Always the live workspace's. */
  historyVersions(blockId: string): Promise<NodeVersion[]>
  /** Open the node's page as it was at `commit`, for reading. */
  historyOpen(commit: string, blockId: string): Promise<OpenedVersion | null>
  /** Let the versions open for reading go. */
  historyClose(): Promise<void>
  /** A row was left: what was written in it becomes a version of the history, sent after its last save. */
  historyCut(): Promise<void>
  /** A block as it is today, while a past version is in view; null when gone. */
  historyTodayBlock(id: string): Promise<Block | null>
  /** Restore the node's page from the version in `scope`, inside the page. */
  restoreVersion(scope: string, blockId: string): Promise<RestoreReceipt>
  undoRestoreVersion(receipt: RestoreReceipt): Promise<void>
  redoRestoreVersion(receipt: RestoreReceipt): Promise<void>
  /** Every live block that carries a tag, with its tags: what tints a link to it. */
  listTaggedBlocks(): Promise<TaggedBlock[]>
  /** Every file node: a block whose whole text is one file link, drawn as its chip where mentioned. */
  listFileNodes(): Promise<FileNode[]>
  /** Every live clipping's id: a link to one ends in a quote mark. */
  listClippingIds(): Promise<string[]>
  /** Every calendar day with its date: what draws a year after a link to a day outside this year. */
  listCalendarDays(): Promise<CalendarDay[]>
  /** The file node a row holding `path` alone stands for (the oldest other one), or null. */
  fileNodeFor(path: string, exceptId: string): Promise<string | null>
  setTagColor(tagId: string, color: string): Promise<void>
  /** The tags a tag extends and the tags below it (T7). */
  getTagExtends(tagId: string): Promise<TagExtends>
  setTagExtends(tagId: string, parents: string[]): Promise<SetTagExtendsResult>
  getInheritedTagFields(tag: string): Promise<InheritedTagField[]>
  deleteTag(tag: string): Promise<DeletedTag>
  /** Replace a tag with another: the merge, one write; `recordReplaceTag` records it. */
  replaceTag(old: string, next: string): Promise<ReplacedTag>
  /** The named sections under a block's Properties: who points at it, by the field's name. */
  getInverseRelations(blockId: string): Promise<InverseRelation[]>
  /** The blocks closest to a page in meaning that nothing ties to it (RB1). */
  getRelated(blockId: string): Promise<RelatedBlocks>
  /** Connect…'s picker: the blocks a question from `from` reaches by what you wrote, for what is typed. */
  connectCandidates(from: string, query: string, limit: number): Promise<BlockWithPlacement[]>
  /** "Connect X to Y": the paths between two blocks, a few that differ (TQ1). */
  connectTrail(from: string, to: string, dismissed?: ReadonlyArray<readonly string[]>): Promise<TrailAnswer>
  keepTrail(request: KeepTrailRequest): Promise<KeptTrail>
  replaceTrailPath(request: ReplaceTrailPathRequest): Promise<ReplacedTrailPath>
  getTrail(id: string): Promise<TrailRecord | null>
  getKeptTrails(from: string, to: string): Promise<TrailRecord[]>
  clearTemplateMarks(blockIds: string[]): Promise<ClearedTemplateMark[]>
  restoreTemplateMarks(marks: ClearedTemplateMark[]): Promise<void>
  unbindTypedFieldRow(bound: BoundFieldRow): Promise<void>
  getTagUsage(tag: string): Promise<TagUsage>
  getOrCreateTagBlock(tag: string): Promise<string>
  searchBlocks(query: string): Promise<BlockWithPlacement[]>
  /** Cmd+F's one list (S3, revised 2026-10-14): the text search and the meaning index, merged. */
  searchAll(query: string, limit: number): Promise<BlockWithPlacement[]>
  semanticStatus(): Promise<SemanticStatus>
  /** The blocks edited most recently: a node picker's list before anything is typed. */
  recentBlocks(): Promise<BlockWithPlacement[]>
  findPropertyOwner(blockId: string): Promise<string | null>
  trashBlock(blockId: string): Promise<void>
  removePlacement(placementId: string): Promise<void>
  /** Delete one rendering: detach it, or trash the node when it was the last place. */
  deleteRendering(placementId: string): Promise<DeletedRendering>
  /** Delete a top-level Library row, leaving plain text where it was used. */
  dissolveLibraryNode(blockId: string): Promise<DissolvedLibraryNode>
  undissolveLibraryNode(receipt: DissolvedLibraryNode): Promise<void>
  libraryNodeUsage(blockId: string): Promise<LibraryNodeUsage>
  /**
   * Rows on the clipboard (docs/plans/rows-on-the-clipboard.md). A copy or
   * cut as its flavours, synchronously, for the copy event to set.
   */
  copyRows(request: CopyRowsRequest): CopiedRows
  /** The clipboard's rows at the target, in one transaction. Recorded as one step. */
  pasteRows(request: PasteRowsRequest): Promise<PastedRows>
  undoPasteRows(receipt: PasteReceipt): Promise<void>
  redoPasteRows(receipt: PasteReceipt): Promise<PasteReceipt>
  /** Copies of the rows, each sibling run's after it. Recorded as one step. */
  duplicateRows(request: DuplicateRowsRequest): Promise<PastedRows>
  /** A node made from an @-mention: filed in the Library as a link target. */
  createLinkTarget(content: string): Promise<BlockWithPlacement>
  /** A search result's empty source search, under its definition; null when it has one. */
  createSourceSearch(defId: string): Promise<BlockWithPlacement | null>
  pinBlock(blockId: string): Promise<Placement>
  unpinBlock(blockId: string): Promise<void>
  getPinnedBlocks(): Promise<BlockWithPlacement[]>
  restoreBlock(blockId: string): Promise<void>
  /** The Trash view (TV1). Delete for good and Empty are not undoable. */
  listTrashEntries(): Promise<TrashEntry[]>
  /** Hear how far a listing's read back from history has got. Returns the unsubscribe. */
  onTrashProgress(callback: (progress: TrashProgress) => void): () => void
  /**
   * Hear the index reloaded from a file changed outside Aleph (LR1), once
   * this window has read again what it shows. Returns the unsubscribe.
   */
  onWorkspaceReloaded(callback: (reload: WorkspaceReload) => void): () => void
  /** Restore from the Trash view: one undo step where history records. */
  restoreFromTrash(blockId: string): Promise<void>
  deleteForGood(ids: string[]): Promise<void>
  emptyTrash(): Promise<void>
  isBlockTrashed(blockId: string): Promise<boolean>
  setBlockNote(id: string, note: string): Promise<string>
  /** Give a block a checkbox, tick or untick it, or take it off with `null` (O8). */
  setTaskState(id: string, state: TaskState | null): Promise<TaskStateChange>
  restoreTaskFields(snapshots: TaskFieldSnapshot[]): Promise<void>
  /** Put back what a repeating tick moved (DT3). */
  undoRepeat(receipt: RepeatReceipt): Promise<void>
  /** A tag's task rows (T9). */
  getTagTask(tagId: string): Promise<TagTaskInfo>
  setTagTask(tagId: string, setting: TagTaskSetting | null): Promise<SetTagTaskResult>
  undoTagTask(tagId: string | null, receipt: SetTagTaskResult): Promise<void>
  getBlocksByTag(tag: string): Promise<ReferenceEntry[]>
  searchTags(query: string): Promise<string[]>
  getTagsWithProperties(propertyIds: string[]): Promise<string[]>
  /** The fields a block with `tag` has, its inherited ones with them (T7). */
  getTagFieldIds(tag: string): Promise<string[]>
  getTagSchema(tag: string): Promise<TagSchemaProperty[]>
  removeSchemaProperty(tag: string, key: string): Promise<TagSchemaProperty[]>
  addTagProperty(tag: string, propertyId: string): Promise<TagSchemaProperty[]>
  removeTagProperty(tag: string, propertyId: string): Promise<TagSchemaProperty[]>
  updateTagPropertyRequired(tag: string, propertyId: string, required: boolean): Promise<void>
  reorderTagProperties(tag: string, orderedPropertyIds: string[]): Promise<void>
  getMissingRequiredProps(blockId: string, tag: string): Promise<MissingRequiredProp[]>
  getBlockProperties(blockId: string): Promise<BlockProperty[]>
  getPlacementCount(blockId: string): Promise<number>
  getRenderingCount(blockId: string): Promise<number>
  /** Renderings less the Library entry: the places an edit reaches (D3). */
  getPlaceCount(blockId: string): Promise<number>
  getReferenceCount(blockId: string): Promise<number>
  /** Whether a placement renders as a clone (docs/plans/library-home-clones.md, D4). */
  isClonePlacement(placementId: string): Promise<boolean>
  /** Add a value to a field; the first value of an empty tag field creates its row. */
  addPropertyValue(field: FieldAddress, value: string, refBlockId: string | null): Promise<PropertyValue>
  rebindPropertyValueRef(valueId: string, newRefBlockId: string, label: string): Promise<void>
  /** A Date value as its value string, `before` what it held, or '' for none. One undo step. */
  /**
   * `repeat`, when given, sets the value's repeater (`after`, '' to drop it;
   * DT4), and `before` is the one it had, for the undo.
   */
  setDatePropertyValue(valueId: string, value: string, before: string, repeat?: DateRepeatChange): Promise<void>
  canTick(blockId: string): Promise<boolean>
  removePropertyValue(valueId: string): Promise<void>
  /** × on a field: its values go, and a tag field is hidden on this block. */
  hideBlockField(blockId: string, propertyId: string): Promise<HiddenBlockField>
  /** Undo of a hide: the field's rows back, shown again. */
  unhideBlockField(receipt: HiddenBlockField): Promise<void>
  /** "+ field" in the tray: a hidden tag field shows again. */
  showBlockField(blockId: string, propertyId: string): Promise<void>
  reorderPropertyValues(propertyId: string, valueIds: string[]): Promise<void>
  getPropertyValueCounts(propertyId: string): Promise<PropertyValueCount[]>
  /** One block as a row, on its canonical placement; null when gone. */
  getBlockRow(blockId: string): Promise<BlockWithPlacement | null>
  getPropertyValueSuggestions(
    propertyDefId: string,
    query: string,
    excludeBlockId: string | null,
  ): Promise<Block[]>
  createPropertyDefinition(name: string, propType: string, multi: boolean): Promise<PropertyDefinition>
  updatePropertyDefinition(id: string, patch: PropertyDefinitionPatch): Promise<PropertyDefinition>
  countFieldDefaultFill(propertyId: string): Promise<number>
  fillFieldDefault(propertyId: string): Promise<string[]>
  deletePropertyDefinition(id: string): Promise<void>
  getOptionsContainer(defId: string): Promise<string | null>
  bindTypedFieldRow(blockId: string, defId?: string | null): Promise<BoundFieldRow | null>
  searchFieldCandidates(tag: string, query: string): Promise<FieldCandidates>
  promoteAdhocKey(key: string): Promise<PromotedAdhocKey>
  unpromoteAdhocKey(receipt: PromotedAdhocKey): Promise<void>
  addTagSlotRow(tagBlockId: string, kind: TagContainerKind): Promise<AddedTagSlotRow>
  settleTagChild(blockId: string): Promise<SettledTagChild | null>
  unsettleTagChild(receipt: SettledTagChild): Promise<void>
  getPropertyDefinitions(): Promise<PropertyDefinition[]>
  getPropertyDefinition(id: string): Promise<PropertyDefinition>
  getOrCreateToday(): Promise<CalendarPath>
  peekToday(): Promise<CalendarPath | null>
  getOrCreateDate(year: number, month: number, day: number): Promise<CalendarPath>
  getDayChildCounts(year: number, month: number): Promise<Array<[number, number]>>
  isCalendarBlock(blockId: string): Promise<boolean>
  getBlockAncestors(blockId: string): Promise<string[]>
  getBlockBreadcrumbs(blockId: string): Promise<ipc.BlockBreadcrumbs>
  getGraphData(): Promise<GraphData>
  /** Which blocks the graph draws, as which node (a tag's block as its tag's). */
  getGraphMembership(): Promise<GraphMembership>
  getGraphPositions(): Promise<GraphPosition[]>
  saveGraphPositions(positions: GraphPosition[]): Promise<void>
  clearGraphPositions(): Promise<void>
  setBlockKind(blockId: string, kind: BlockKind | null): Promise<void>
  /** A code block's header (C3): its language first; null names none. */
  setCodeHeader(blockId: string, header: string | null): Promise<void>
  /**
   * A passage clipped from a PDF (MD2, docs/plans/media-figures.md): a quote
   * block under `hostId`, the row whose PDF was open, in page order among
   * the clippings there; `place` is its `:NOTER_PAGE:` value.
   */
  clipPassage(hostId: string, passage: string, place: string, path: string): Promise<BlockWithPlacement>
  /** The clippings of the PDF at `path`, wherever they are, and the host's from before a clipping carried its PDF (MD2b). */
  listClippings(path: string, hostId: string | null): Promise<Clipping[]>
  getSearchQuery(blockId: string): Promise<SearchQuery | null>
  setSearchQuery(blockId: string, query: SearchQuery): Promise<void>
  /** The definitions of a block's fields that accept a node as a value (FD1). */
  fieldsTakingNode(holderId: string, nodeId: string): Promise<string[]>
  /** Quick capture's draft, landed at the end of today (W2, docs/plans/capture-draft.md); null for a blank one. */
  fileCapture(draft: CaptureDraft): Promise<BlockWithPlacement | null>
  /** How the list under a block shows (V1, docs/plans/views.md); null clears it. */
  getBlockView(blockId: string): Promise<BlockView | null>
  setBlockView(blockId: string, view: BlockView | null): Promise<void>
  /** The fields View… offers: those that apply to the rows the list shows. */
  viewFieldIds(blockId: string): Promise<string[]>
  executeSearchQuery(blockId: string, query: SearchQuery): Promise<BlockWithPlacement[]>
  /** An attachment's bytes into the workspace folder's assets/ (A1,
   *  docs/plans/attachments.md). The link that names it is an ordinary
   *  text edit, recorded by the editor's own undo path. */
  saveAsset(name: string, bytes: ArrayBuffer): Promise<SavedAsset>
  /** The OS file dialog; each pick is copied into assets/ (A2). */
  pickAttachments(): Promise<SavedAsset[]>
  /** The Storage section's numbers (A3). */
  assetStorageStats(): Promise<AssetStorageStats>
  /** Move every unused attachment to the OS trash; how many went (A3). */
  trashUnusedAssets(): Promise<number>
  /** Rename an attachment's file; every link to it follows, in any block. */
  renameAsset(relPath: string, newName: string): Promise<RenamedAsset>
  /** Open an attachment in its OS default app (A2). */
  openAsset(relPath: string): Promise<void>
  /** Show an attachment in the system's file manager (A2). */
  revealAsset(relPath: string): Promise<void>
  /** An image's resized width in this block — a local convenience beside
   *  graph positions, outside history (decided 2026-10-02). Null is the
   *  default. Keyed by block and path: one row can hold several images. */
  getAssetWidth(blockId: string, path: string): Promise<number | null>
  setAssetWidth(blockId: string, path: string, width: number | null): Promise<void>
}

class ElectronLocalDataService implements LocalDataService {
  getBlock(id: string) { return ipc.getBlock(id) }
  saveAsset(name: string, bytes: ArrayBuffer) { return ipc.saveAsset(name, bytes) }
  pickAttachments() { return ipc.pickAttachments() }
  assetStorageStats() { return ipc.assetStorageStats() }
  trashUnusedAssets() { return ipc.trashUnusedAssets() }
  renameAsset(relPath: string, newName: string) { return ipc.renameAsset(relPath, newName) }
  openAsset(relPath: string) { return ipc.openAsset(relPath) }
  revealAsset(relPath: string) { return ipc.revealAsset(relPath) }
  getAssetWidth(blockId: string, path: string) { return ipc.getAssetWidth(blockId, path) }
  setAssetWidth(blockId: string, path: string, width: number | null) { return ipc.setAssetWidth(blockId, path, width) }
  linkUnlinkedMention(sourceBlockId: string, targetBlockId: string) {
    return ipc.linkUnlinkedMention(sourceBlockId, targetBlockId)
  }
  createBlock(content: string, blockType: string | null, parentId: string | null, position: string) {
    const call = ipc.createBlock(content, blockType, parentId, position)
    return parentId === PROPERTIES_BLOCK_ID ? touchesDefinitions(call) : call
  }
  createLinkTarget(content: string) { return touchesLibrary(ipc.createLinkTarget(content)) }
  createSourceSearch(defId: string) { return ipc.createSourceSearch(defId) }
  updateBlock(id: string, content: string, blockType: string | null, opts?: { labelsLater?: boolean; keepLabels?: boolean }) {
    return ipc.updateBlock(id, content, blockType, opts)
  }
  getChildren(parentId: string | null) { return ipc.getChildren(parentId) }
  getChildUnder(parentId: string, blockId: string) { return ipc.getChildUnder(parentId, blockId) }
  getChildrenOf(parentIds: (string | null)[]) { return ipc.getChildrenOf(parentIds) }
  placementsUnder(rootId: string, placementIds: string[]) { return ipc.placementsUnder(rootId, placementIds) }
  countRowsUnder(blockIds: string[]) { return ipc.countRowsUnder(blockIds) }
  createPlacement(blockId: string, parentId: string | null, position: string, isReference?: boolean) {
    const call = touchesLibrary(ipc.createPlacement(blockId, parentId, position, isReference), blockId)
    return parentId === PROPERTIES_BLOCK_ID ? touchesDefinitions(call) : call
  }
  movePlacement(
    placementId: string,
    newParentId: string | null,
    newPosition: string,
    undoingPromotion?: boolean,
    restoringLibrary?: boolean,
  ) {
    // Into Properties makes a definition, undo of that unmakes it; the
    // old parent is not known here, so every move counts. A move can also
    // take a node's second place away, or give it one, so the Library too.
    return touchesDefinitions(
      touchesLibrary(ipc.movePlacement(placementId, newParentId, newPosition, undoingPromotion, restoringLibrary)),
    )
  }
  getBlockReferences(
    blockId: string,
    mentionsLimit: number, mentionsOffset: number,
    clonesLimit: number, clonesOffset: number,
    propertyLimit: number, propertyOffset: number,
    currentParentId: string | null,
  ) {
    return ipc.getBlockReferences(blockId, mentionsLimit, mentionsOffset, clonesLimit, clonesOffset, propertyLimit, propertyOffset, currentParentId)
  }
  getUnlinkedMentions(blockId: string, limit: number, offset: number) {
    return ipc.getUnlinkedMentions(blockId, limit, offset)
  }
  convertToClone(containerPlacementId: string, referencedBlockId: string, asReference?: boolean) {
    return touchesLibrary(ipc.convertToClone(containerPlacementId, referencedBlockId, asReference), referencedBlockId)
  }
  reifyPlacementToWrapper(placementId: string) {
    return touchesLibrary(ipc.reifyPlacementToWrapper(placementId))
  }
  getBlockTags(blockId: string) { return ipc.getBlockTags(blockId) }
  addTag(blockId: string, tag: string) { return announcesTag(touchesTags(touchesLibrary(ipc.addTag(blockId, tag), blockId), blockId), blockId, tag) }
  removeTag(blockId: string, tag: string) { return touchesTags(touchesLibrary(ipc.removeTag(blockId, tag), blockId), blockId) }
  renameTag(oldName: string, newName: string) { return ipc.renameTag(oldName, newName) }
  listTagColors() { return ipc.listTagColors() }
  listTaggedBlocks() { return ipc.listTaggedBlocks() }
  listFileNodes() { return ipc.listFileNodes() }
  listClippingIds() { return ipc.listClippingIds() }
  listCalendarDays() { return ipc.listCalendarDays() }
  fileNodeFor(path: string, exceptId: string) { return ipc.fileNodeFor(path, exceptId) }
  setTagColor(tagId: string, color: string) { return ipc.setTagColor(tagId, color) }
  getTagChildTag(tagId: string) { return ipc.getTagChildTag(tagId) }
  setTagChildTag(tagId: string, childId: string | null) { return ipc.setTagChildTag(tagId, childId) }
  getClippingsTag() { return ipc.getClippingsTag() }
  setClippingsTag(tagId: string | null) { return ipc.setClippingsTag(tagId) }
  recordActivityEvent(report: ActivityReport) { return ipc.recordActivityEvent(report) }
  getRecordActivity() { return ipc.getRecordActivity() }
  setRecordActivity(on: boolean) { return ipc.setRecordActivity(on) }
  listRecentNodes(limit: number) { return ipc.listRecentNodes(limit) }
  getSidebarSettings() { return ipc.getSidebarSettings() }
  setSidebarSettings(settings: SidebarSettings) { return ipc.setSidebarSettings(settings) }
  historyVersions(blockId: string) { return ipc.historyVersions(blockId) }
  historyOpen(commit: string, blockId: string) { return ipc.historyOpen(commit, blockId) }
  historyClose() { return ipc.historyClose() }
  historyCut() { return ipc.historyCut() }
  historyTodayBlock(id: string) { return ipc.historyTodayBlock(id) }
  restoreVersion(scope: string, blockId: string) { return touchesLibrary(ipc.historyRestore(scope, blockId)) }
  undoRestoreVersion(receipt: RestoreReceipt) { return touchesLibrary(ipc.historyUndoRestore(receipt)) }
  redoRestoreVersion(receipt: RestoreReceipt) { return touchesLibrary(ipc.historyRedoRestore(receipt)) }
  getTagExtends(tagId: string) { return ipc.getTagExtends(tagId) }
  setTagExtends(tagId: string, parents: string[]) { return ipc.setTagExtends(tagId, parents) }
  getInheritedTagFields(tag: string) { return ipc.getInheritedTagFields(tag) }
  deleteTag(tag: string) { return touchesLibrary(ipc.deleteTag(tag)) }
  replaceTag(old: string, next: string) { return touchesLibrary(ipc.replaceTag(old, next)) }
  getInverseRelations(blockId: string) { return ipc.getInverseRelations(blockId) }
  getRelated(blockId: string) { return ipc.getRelated(blockId) }
  connectCandidates(from: string, query: string, limit: number) { return ipc.connectCandidates(from, query, limit) }
  connectTrail(from: string, to: string, dismissed?: ReadonlyArray<readonly string[]>) { return ipc.connectTrail(from, to, dismissed) }
  keepTrail(request: KeepTrailRequest) { return touchesLibrary(ipc.keepTrail(request)) }
  replaceTrailPath(request: ReplaceTrailPathRequest) { return touchesLibrary(ipc.replaceTrailPath(request)) }
  getTrail(id: string) { return ipc.getTrail(id) }
  getKeptTrails(from: string, to: string) { return ipc.getKeptTrails(from, to) }
  clearTemplateMarks(blockIds: string[]) { return ipc.clearTemplateMarks(blockIds) }
  restoreTemplateMarks(marks: ClearedTemplateMark[]) { return ipc.restoreTemplateMarks(marks) }
  unbindTypedFieldRow(bound: BoundFieldRow) { return touchesDefinitions(ipc.unbindTypedFieldRow(bound)) }
  getTagUsage(tag: string) { return ipc.getTagUsage(tag) }
  getOrCreateTagBlock(tag: string) { return ipc.getOrCreateTagBlock(tag) }
  searchBlocks(query: string) { return ipc.searchBlocks(query) }
  searchAll(query: string, limit: number) { return ipc.searchAll(query, limit) }
  semanticStatus() { return ipc.semanticStatus() }
  recentBlocks() { return ipc.recentBlocks() }
  findPropertyOwner(blockId: string) { return ipc.findPropertyOwner(blockId) }
  trashBlock(blockId: string) { return touchesDefinitions(touchesLibrary(ipc.trashBlock(blockId))) }
  removePlacement(placementId: string) { return touchesLibrary(ipc.removePlacement(placementId)) }
  deleteRendering(placementId: string) { return touchesDefinitions(touchesLibrary(ipc.deleteRendering(placementId))) }
  dissolveLibraryNode(blockId: string) { return touchesDefinitions(touchesLibrary(ipc.dissolveLibraryNode(blockId), blockId)) }
  undissolveLibraryNode(receipt: DissolvedLibraryNode) {
    return touchesDefinitions(touchesLibrary(ipc.undissolveLibraryNode(receipt), receipt.blockId))
  }
  // A paste can file tagged copies in the Library and take them out again.
  copyRows(request: CopyRowsRequest) { return ipc.copyRowsSync(request) }
  pasteRows(request: PasteRowsRequest) { return touchesLibrary(ipc.pasteRows(request)) }
  undoPasteRows(receipt: PasteReceipt) { return touchesLibrary(ipc.undoPasteRows(receipt)) }
  redoPasteRows(receipt: PasteReceipt) { return touchesLibrary(ipc.redoPasteRows(receipt)) }
  duplicateRows(request: DuplicateRowsRequest) { return touchesLibrary(ipc.duplicateRows(request)) }
  libraryNodeUsage(blockId: string) { return ipc.libraryNodeUsage(blockId) }
  pinBlock(blockId: string) { return ipc.pinBlock(blockId) }
  unpinBlock(blockId: string) { return ipc.unpinBlock(blockId) }
  getPinnedBlocks() { return ipc.getPinnedBlocks() }
  restoreBlock(blockId: string) { return touchesDefinitions(touchesLibrary(ipc.restoreBlock(blockId))) }
  listTrashEntries() { return ipc.listTrashEntries() }
  onTrashProgress(callback: (progress: TrashProgress) => void) { return ipc.onTrashProgress(callback) }
  onWorkspaceReloaded(callback: (reload: WorkspaceReload) => void) {
    reloadListeners.add(callback)
    return () => { reloadListeners.delete(callback) }
  }
  restoreFromTrash(blockId: string) { return this.restoreBlock(blockId) }
  async deleteForGood(ids: string[]) {
    await ipc.deleteForGood(ids)
    bridgeBump(['trash'])
  }
  async emptyTrash() {
    await ipc.emptyTrash()
    bridgeBump(['trash'])
  }
  isBlockTrashed(blockId: string) { return ipc.isBlockTrashed(blockId) }
  setBlockNote(id: string, note: string) { return ipc.setBlockNote(id, note) }
  async setTaskState(id: string, state: TaskState | null) {
    // Every parent it sits under counts its finished tasks again, and a
    // field a tag maps the box onto shows its new value (T9).
    const change = await ipc.setTaskState(id, state)
    bridgeBump([`block:${id}`, `properties:${id}`, ...change.parents.map((p) => `children:${p}`)])
    return change
  }
  async restoreTaskFields(snapshots: TaskFieldSnapshot[]) {
    await ipc.restoreTaskFields(snapshots)
    bridgeBump(snapshots.map((s) => `properties:${s.blockId}`))
  }
  async undoRepeat(receipt: RepeatReceipt) {
    await ipc.undoRepeat(receipt)
    bridgeBump([`block:${receipt.blockId}`, `properties:${receipt.blockId}`])
  }
  getTagTask(tagId: string) { return ipc.getTagTask(tagId) }
  // Boxes and fields on many blocks change: every row reads again.
  async setTagTask(tagId: string, setting: TagTaskSetting | null) {
    const r = await ipc.setTagTask(tagId, setting)
    bridgeBump()
    return r
  }
  async undoTagTask(tagId: string | null, receipt: SetTagTaskResult) {
    await ipc.undoTagTask(tagId, receipt)
    bridgeBump()
  }
  getBlocksByTag(tag: string) { return ipc.getBlocksByTag(tag) }
  searchTags(query: string) { return ipc.searchTags(query) }
  getTagsWithProperties(propertyIds: string[]) { return ipc.getTagsWithProperties(propertyIds) }
  getTagFieldIds(tag: string) { return ipc.getTagFieldIds(tag) }
  getTagSchema(tag: string) { return ipc.getTagSchema(tag) }
  removeSchemaProperty(tag: string, key: string) { return ipc.removeSchemaProperty(tag, key) }
  addTagProperty(tag: string, propertyId: string) { return ipc.addTagProperty(tag, propertyId) }
  removeTagProperty(tag: string, propertyId: string) { return ipc.removeTagProperty(tag, propertyId) }
  updateTagPropertyRequired(tag: string, propertyId: string, required: boolean) {
    return ipc.updateTagPropertyRequired(tag, propertyId, required)
  }
  reorderTagProperties(tag: string, orderedPropertyIds: string[]) {
    return ipc.reorderTagProperties(tag, orderedPropertyIds)
  }
  getMissingRequiredProps(blockId: string, tag: string) {
    return ipc.getMissingRequiredProps(blockId, tag)
  }
  getBlockProperties(blockId: string) { return ipc.getBlockProperties(blockId) }
  getPlacementCount(blockId: string) { return ipc.getPlacementCount(blockId) }
  getRenderingCount(blockId: string) { return ipc.getRenderingCount(blockId) }
  getPlaceCount(blockId: string) { return ipc.getPlaceCount(blockId) }
  isClonePlacement(placementId: string) { return ipc.isClonePlacement(placementId) }
  getReferenceCount(blockId: string) { return ipc.getReferenceCount(blockId) }
  addPropertyValue(field: FieldAddress, value: string, refBlockId: string | null) {
    return ipc.addPropertyValue(field, value, refBlockId)
  }
  rebindPropertyValueRef(valueId: string, newRefBlockId: string, label: string) {
    return ipc.rebindPropertyValueRef(valueId, newRefBlockId, label)
  }
  setDatePropertyValue(valueId: string, value: string, _before: string, repeat?: DateRepeatChange) {
    return ipc.setDatePropertyValue(valueId, value, repeat?.after)
  }
  canTick(blockId: string) {
    return ipc.canTick(blockId)
  }
  removePropertyValue(valueId: string) { return ipc.removePropertyValue(valueId) }
  hideBlockField(blockId: string, propertyId: string) { return ipc.hideBlockField(blockId, propertyId) }
  unhideBlockField(receipt: HiddenBlockField) { return ipc.unhideBlockField(receipt) }
  showBlockField(blockId: string, propertyId: string) { return ipc.showBlockField(blockId, propertyId) }
  reorderPropertyValues(propertyId: string, valueIds: string[]) {
    return ipc.reorderPropertyValues(propertyId, valueIds)
  }
  getPropertyValueCounts(propertyId: string) { return ipc.getPropertyValueCounts(propertyId) }
  getBlockRow(blockId: string) { return ipc.getBlockRow(blockId) }
  getPropertyValueSuggestions(propertyDefId: string, query: string, excludeBlockId: string | null) {
    return ipc.getPropertyValueSuggestions(propertyDefId, query, excludeBlockId)
  }
  createPropertyDefinition(name: string, propType: string, multi: boolean) {
    return touchesDefinitions(ipc.createPropertyDefinition(name, propType, multi))
  }
  updatePropertyDefinition(id: string, patch: PropertyDefinitionPatch) {
    // The type rides in `PropertyDefinitionsContext`, for the field's bullet.
    return touchesDefinitions(ipc.updatePropertyDefinition(id, patch))
  }
  countFieldDefaultFill(propertyId: string) { return ipc.countFieldDefaultFill(propertyId) }
  fillFieldDefault(propertyId: string) { return ipc.fillFieldDefault(propertyId) }
  deletePropertyDefinition(id: string) { return ipc.deletePropertyDefinition(id) }
  getOptionsContainer(defId: string) { return ipc.getOptionsContainer(defId) }
  bindTypedFieldRow(blockId: string, defId?: string | null) { return touchesDefinitions(ipc.bindTypedFieldRow(blockId, defId)) }
  searchFieldCandidates(tag: string, query: string) { return ipc.searchFieldCandidates(tag, query) }
  promoteAdhocKey(key: string) { return touchesDefinitions(ipc.promoteAdhocKey(key)) }
  unpromoteAdhocKey(receipt: PromotedAdhocKey) { return touchesDefinitions(ipc.unpromoteAdhocKey(receipt)) }
  addTagSlotRow(tagBlockId: string, kind: TagContainerKind) { return ipc.addTagSlotRow(tagBlockId, kind) }
  // Promoting a row to Fields binds its children, which can mint definitions.
  settleTagChild(blockId: string) { return touchesDefinitions(ipc.settleTagChild(blockId)) }
  unsettleTagChild(receipt: SettledTagChild) { return touchesDefinitions(ipc.unsettleTagChild(receipt)) }
  getPropertyDefinitions() { return ipc.getPropertyDefinitions() }
  getPropertyDefinition(id: string) { return ipc.getPropertyDefinition(id) }
  getOrCreateToday() { return ipc.getOrCreateToday() }
  peekToday() { return ipc.peekToday() }
  getOrCreateDate(year: number, month: number, day: number) { return ipc.getOrCreateDate(year, month, day) }
  getDayChildCounts(year: number, month: number) { return ipc.getDayChildCounts(year, month) }
  isCalendarBlock(blockId: string) { return ipc.isCalendarBlock(blockId) }
  getBlockAncestors(blockId: string) { return ipc.getBlockAncestors(blockId) }
  getBlockBreadcrumbs(blockId: string) { return ipc.getBlockBreadcrumbs(blockId) }
  getGraphData() { return ipc.getGraphData() }
  getGraphMembership() { return ipc.getGraphMembership() }
  getGraphPositions() { return ipc.getGraphPositions() }
  saveGraphPositions(positions: GraphPosition[]) { return ipc.saveGraphPositions(positions) }
  clearGraphPositions() { return ipc.clearGraphPositions() }
  setBlockKind(blockId: string, kind: BlockKind | null) { return ipc.setBlockKind(blockId, kind) }
  setCodeHeader(blockId: string, header: string | null) { return ipc.setCodeHeader(blockId, header) }
  clipPassage(hostId: string, passage: string, place: string, path: string) { return ipc.clipPassage(hostId, passage, place, path) }
  listClippings(path: string, hostId: string | null) { return ipc.listClippings(path, hostId) }
  settleLabels(id: string) { return ipc.settleLabels(id) }
  takeRelabelReceipt(id: string) { return ipc.takeRelabelReceipt(id) }
  restoreLabels(receipt: RelabelReceipt) { return ipc.restoreLabels(receipt) }
  mayHaveOtherNames(id: string) { return ipc.mayHaveOtherNames(id) }
  setOtherNames(id: string, names: string[], renamed: Array<{ from: string; to: string }>) {
    return ipc.setOtherNames(id, names, renamed)
  }
  makeMainName(id: string, name: string) { return ipc.makeMainName(id, name) }
  restoreNames(id: string, content: string, names: string[]) { return ipc.restoreNames(id, content, names) }
  getSearchQuery(blockId: string) { return ipc.getSearchQuery(blockId) }
  setSearchQuery(blockId: string, query: SearchQuery) { return ipc.setSearchQuery(blockId, query) }
  fieldsTakingNode(holderId: string, nodeId: string) { return ipc.fieldsTakingNode(holderId, nodeId) }
  fileCapture(draft: CaptureDraft) { return ipc.fileCapture(draft) }
  getBlockView(blockId: string) { return ipc.getBlockView(blockId) }
  viewFieldIds(blockId: string) { return ipc.viewFieldIds(blockId) }
  setBlockView(blockId: string, view: BlockView | null) { return ipc.setBlockView(blockId, view) }
  executeSearchQuery(blockId: string, query: SearchQuery) {
    return ipc.executeSearchQuery(blockId, query)
  }
}

// Raw service: speaks directly to the main process. Used by the history
// replay path, by the typing autosave (so each keystroke isn't recorded), and
// by callers that need to bypass history.
export const rawLocalDataService: LocalDataService = new ElectronLocalDataService()

// Recorded service: every mutating call auto-records a typed history command
// for the methods whose inverse is derivable from input + a single read. The
// rest (movePlacement, removePlacement, removePropertyValue,
// reorderPropertyValues, rebindPropertyValueRef, restoreBlock,
// convertToClone) are passthroughs here; callers use the explicit `record*`
// helpers in `./history/record.ts` when they want history. This is the
// default service surface for application code — components and hooks import
// `localDataService` and get history for free.
import { RecordedLocalDataService } from './history/recorded-data-service.js'
import { setRawForRecord } from './history/record.js'
import { historyStore } from './history/history-store.js'
import { endTextEditOn } from './history/text-edit-coalesce.js'

export const localDataService: LocalDataService = new RecordedLocalDataService(
  rawLocalDataService,
)

// Wire singletons so history replay and `record*` helpers can call the raw
// backend directly.
historyStore.setRawService(rawLocalDataService)
setRawForRecord(rawLocalDataService)

/**
 * How long writes must pause before the search nodes on screen run again. A
 * burst (a batch, an undo of many steps) runs them once, at its end.
 */
const GRAPH_CHANGED_SETTLE_MS = 50

/** How long another window's writes must pause before this one reads again (W1). */
const OTHER_WINDOW_SETTLE_MS = 300

/** How long writes must pause before the collapsed search nodes catch up. */
const GRAPH_SETTLED_MS = 1000

/**
 * Bump `GRAPH_CHANGED_TOPIC` after every write, from any caller (history
 * replay and the typing autosave included): the main process sends one
 * signal for each. `GRAPH_SETTLED_TOPIC` follows once the writes pause.
 * Called once, by the app's entry.
 */
/**
 * Another window wrote (W1): a row's editor owns its text once painted, so
 * the rows not being typed in take their block's text from the index again.
 * No input event goes out, so nothing is written back.
 */
async function repaintEditorsFromIndex(changed?: ReadonlySet<string>): Promise<void> {
  const active = document.activeElement
  const all = [...document.querySelectorAll<HTMLElement>('.block-editor-input[data-block-id]:not([data-pill-widget])')]
  // The editor being typed in, its block changed outside Aleph (a reload,
  // LR1): its hook takes the new text, or keeps typing not yet saved.
  const focused = all.find(el => el === active || el.contains(active))
  if (focused !== undefined && changed?.has(focused.dataset['blockId']!) === true) {
    const id = focused.dataset['blockId']!
    void ipc.getBlock(id).then(b => {
      focused.dispatchEvent(new CustomEvent(RELOADED_TEXT_EVENT, { detail: b.content }))
    }).catch(() => {})
  }
  const editors = all.filter(el => el !== focused)
  const ids = [...new Set(editors.map(el => el.dataset['blockId']!))]
  const blocks = await Promise.all(ids.map(id => ipc.getBlock(id).catch(() => null)))
  const content = new Map(blocks.flatMap(b => (b === null ? [] : [[b.id, b.content] as const])))
  for (const el of editors) {
    const next = content.get(el.dataset['blockId']!)
    if (next !== undefined && el !== document.activeElement && serializeEditorDOM(el) !== next) setEditorContent(el, next)
  }
}

/** Who hears a reload once this window has read again (the toast). */
const reloadListeners = new Set<(reload: WorkspaceReload) => void>()

/**
 * The index reloaded from a file changed outside Aleph (LR1,
 * docs/plans/live-reload.md): the window keeps its tabs, caret, scroll and
 * selection, and reads again everything it shows; the editors not being
 * typed in take their new text, and the undo steps that named a changed
 * block are marked, so an undo never reverts an edit made outside.
 */
function listenForWorkspaceReloads(): void {
  ipc.onWorkspaceReloaded(reload => {
    const changed = new Set(reload.changed)
    endTextEditOn(changed)
    historyStore.forget(reload.changed)
    bridgeBump()
    void repaintEditorsFromIndex(changed)
    for (const listener of reloadListeners) listener(reload)
  })
}

export function listenForGraphChanges(): void {
  listenForWorkspaceReloads()
  const debounced = (topic: string, ms: number) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    return () => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        bridgeBump([topic])
      }, ms)
    }
  }
  const changed = debounced(GRAPH_CHANGED_TOPIC, GRAPH_CHANGED_SETTLE_MS)
  const settled = debounced(GRAPH_SETTLED_TOPIC, GRAPH_SETTLED_MS)
  // A write another window made (W1, docs/plans/tabs-and-windows.md): this
  // window's lists and rows don't know of it, so everything on screen reads
  // again, once the writes pause. A write with no window named, or this
  // window's own, refreshes by topic as before.
  let own: number | null = null
  void ipc.windowId().then(id => {
    own = id
  })
  let elsewhere: ReturnType<typeof setTimeout> | null = null
  ipc.onGraphChanged(({ from }) => {
    changed()
    settled()
    if (own === null || from.length === 0 || from.includes(own)) return
    if (elsewhere !== null) clearTimeout(elsewhere)
    elsewhere = setTimeout(() => {
      elsewhere = null
      bridgeBump()
      void repaintEditorsFromIndex()
    }, OTHER_WINDOW_SETTLE_MS)
  })
}
