import type {
  Block,
  BlockKind,
  BlockProperty,
  BlockReferences,
  BlockTag,
  BlockWithPlacement,
  CalendarPath,
  CalendarYear,
  GraphData,
  GraphPosition,
  Placement,
  PropertyDefinition,
  PropertyValue,
  ReferenceEntry,
  SearchQuery,
  TagSchemaProperty,
  MissingRequiredProp,
  UnlinkedMentions,
} from '@aleph/shared'
import * as tauri from '../lib/tauri.js'

// Interface — hooks program against this, never against tauri.ts directly.
export interface LocalDataService {
  getBlock(id: string): Promise<Block>
  linkUnlinkedMention(
    sourceBlockId: string,
    targetBlockId: string,
    targetLabel: string,
  ): Promise<Block>
  createBlock(
    content: string,
    blockType: string | null,
    parentId: string | null,
    position: string,
  ): Promise<BlockWithPlacement>
  updateBlock(id: string, content: string, blockType: string | null): Promise<Block>
  getChildren(parentId: string | null): Promise<BlockWithPlacement[]>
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
  ): Promise<Placement>
  getBacklinks(blockId: string): Promise<BlockWithPlacement[]>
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
    libraryPosition: string,
  ): Promise<BlockWithPlacement>
  reifyPlacementToWrapper(placementId: string): Promise<BlockWithPlacement>
  getBlockTags(blockId: string): Promise<BlockTag[]>
  addTag(blockId: string, tag: string): Promise<void>
  removeTag(blockId: string, tag: string): Promise<void>
  renameTag(oldName: string, newName: string): Promise<void>
  getOrCreateTagBlock(tag: string): Promise<string>
  searchBlocks(query: string): Promise<BlockWithPlacement[]>
  findPropertyOwner(blockId: string): Promise<string | null>
  trashBlock(blockId: string): Promise<void>
  removePlacement(placementId: string): Promise<void>
  pinBlock(blockId: string): Promise<Placement>
  unpinBlock(blockId: string): Promise<void>
  getPinnedBlocks(): Promise<BlockWithPlacement[]>
  restoreBlock(blockId: string): Promise<void>
  listTrash(): Promise<Block[]>
  isBlockTrashed(blockId: string): Promise<boolean>
  getBlocksByTag(tag: string): Promise<ReferenceEntry[]>
  searchTags(query: string): Promise<string[]>
  getTagsWithProperties(propertyIds: string[]): Promise<string[]>
  getTagSchema(tag: string): Promise<TagSchemaProperty[]>
  addSchemaProperty(tag: string, key: string, propType?: string): Promise<TagSchemaProperty[]>
  removeSchemaProperty(tag: string, key: string): Promise<TagSchemaProperty[]>
  addTagProperty(tag: string, propertyId: string): Promise<TagSchemaProperty[]>
  removeTagProperty(tag: string, propertyId: string): Promise<TagSchemaProperty[]>
  updateTagPropertyRequired(tag: string, propertyId: string, required: boolean): Promise<void>
  reorderTagProperties(tag: string, orderedPropertyIds: string[]): Promise<void>
  getMissingRequiredProps(blockId: string, tag: string): Promise<MissingRequiredProp[]>
  getBlockProperties(blockId: string): Promise<BlockProperty[]>
  setBlockProperty(blockId: string, key: string, value: string, source: string): Promise<BlockProperty>
  getPlacementCount(blockId: string): Promise<number>
  getRenderingCount(blockId: string): Promise<number>
  getReferenceCount(blockId: string): Promise<number>
  addPropertyValue(propertyId: string, value: string, refBlockId: string | null): Promise<PropertyValue>
  rebindPropertyValueRef(valueId: string, newRefBlockId: string, label: string): Promise<void>
  removePropertyValue(valueId: string): Promise<void>
  removeBlockProperty(blockId: string, propertyId: string): Promise<void>
  addBlockProperty(blockId: string, propertyId: string): Promise<void>
  reorderPropertyValues(propertyId: string, valueIds: string[]): Promise<void>
  getPropertyValueSuggestions(
    propertyDefId: string,
    query: string,
    excludeBlockId: string | null,
  ): Promise<Block[]>
  createPropertyDefinition(name: string, propType: string, multi: boolean): Promise<PropertyDefinition>
  updatePropertyDefinition(id: string, name: string, propType: string, multi: boolean): Promise<PropertyDefinition>
  deletePropertyDefinition(id: string): Promise<void>
  getPropertyDefinitions(): Promise<PropertyDefinition[]>
  getPropertyDefinition(id: string): Promise<PropertyDefinition>
  getOrCreateToday(): Promise<CalendarPath>
  peekToday(): Promise<CalendarPath | null>
  getOrCreateDate(year: number, month: number, day: number): Promise<CalendarPath>
  getCalendarTree(): Promise<CalendarYear[]>
  getDayChildCounts(year: number, month: number): Promise<Array<[number, number]>>
  getBlockAncestors(blockId: string): Promise<string[]>
  getBlockBreadcrumbs(blockId: string): Promise<tauri.BlockBreadcrumbs>
  getGraphData(): Promise<GraphData>
  getGraphPositions(): Promise<GraphPosition[]>
  saveGraphPositions(positions: GraphPosition[]): Promise<void>
  clearGraphPositions(): Promise<void>
  setBlockKind(blockId: string, kind: BlockKind | null): Promise<void>
  getSearchQuery(blockId: string): Promise<SearchQuery | null>
  setSearchQuery(blockId: string, query: SearchQuery): Promise<void>
  executeSearchQuery(blockId: string, query: SearchQuery): Promise<BlockWithPlacement[]>
}

class TauriLocalDataService implements LocalDataService {
  getBlock(id: string) { return tauri.getBlock(id) }
  linkUnlinkedMention(sourceBlockId: string, targetBlockId: string, targetLabel: string) {
    return tauri.linkUnlinkedMention(sourceBlockId, targetBlockId, targetLabel)
  }
  createBlock(content: string, blockType: string | null, parentId: string | null, position: string) {
    return tauri.createBlock(content, blockType, parentId, position)
  }
  updateBlock(id: string, content: string, blockType: string | null) {
    return tauri.updateBlock(id, content, blockType)
  }
  getChildren(parentId: string | null) { return tauri.getChildren(parentId) }
  createPlacement(blockId: string, parentId: string | null, position: string, isReference?: boolean) {
    return tauri.createPlacement(blockId, parentId, position, isReference)
  }
  movePlacement(placementId: string, newParentId: string | null, newPosition: string) {
    return tauri.movePlacement(placementId, newParentId, newPosition)
  }
  getBacklinks(blockId: string) { return tauri.getBacklinks(blockId) }
  getBlockReferences(
    blockId: string,
    mentionsLimit: number, mentionsOffset: number,
    clonesLimit: number, clonesOffset: number,
    propertyLimit: number, propertyOffset: number,
    currentParentId: string | null,
  ) {
    return tauri.getBlockReferences(blockId, mentionsLimit, mentionsOffset, clonesLimit, clonesOffset, propertyLimit, propertyOffset, currentParentId)
  }
  getUnlinkedMentions(blockId: string, limit: number, offset: number) {
    return tauri.getUnlinkedMentions(blockId, limit, offset)
  }
  convertToClone(containerPlacementId: string, referencedBlockId: string, libraryPosition: string) {
    return tauri.convertToClone(containerPlacementId, referencedBlockId, libraryPosition)
  }
  reifyPlacementToWrapper(placementId: string) {
    return tauri.reifyPlacementToWrapper(placementId)
  }
  getBlockTags(blockId: string) { return tauri.getBlockTags(blockId) }
  addTag(blockId: string, tag: string) { return tauri.addTag(blockId, tag) }
  removeTag(blockId: string, tag: string) { return tauri.removeTag(blockId, tag) }
  renameTag(oldName: string, newName: string) { return tauri.renameTag(oldName, newName) }
  getOrCreateTagBlock(tag: string) { return tauri.getOrCreateTagBlock(tag) }
  searchBlocks(query: string) { return tauri.searchBlocks(query) }
  findPropertyOwner(blockId: string) { return tauri.findPropertyOwner(blockId) }
  trashBlock(blockId: string) { return tauri.trashBlock(blockId) }
  removePlacement(placementId: string) { return tauri.removePlacement(placementId) }
  pinBlock(blockId: string) { return tauri.pinBlock(blockId) }
  unpinBlock(blockId: string) { return tauri.unpinBlock(blockId) }
  getPinnedBlocks() { return tauri.getPinnedBlocks() }
  restoreBlock(blockId: string) { return tauri.restoreBlock(blockId) }
  listTrash() { return tauri.listTrash() }
  isBlockTrashed(blockId: string) { return tauri.isBlockTrashed(blockId) }
  getBlocksByTag(tag: string) { return tauri.getBlocksByTag(tag) }
  searchTags(query: string) { return tauri.searchTags(query) }
  getTagsWithProperties(propertyIds: string[]) { return tauri.getTagsWithProperties(propertyIds) }
  getTagSchema(tag: string) { return tauri.getTagSchema(tag) }
  addSchemaProperty(tag: string, key: string, propType?: string) { return tauri.addSchemaProperty(tag, key, propType) }
  removeSchemaProperty(tag: string, key: string) { return tauri.removeSchemaProperty(tag, key) }
  addTagProperty(tag: string, propertyId: string) { return tauri.addTagProperty(tag, propertyId) }
  removeTagProperty(tag: string, propertyId: string) { return tauri.removeTagProperty(tag, propertyId) }
  updateTagPropertyRequired(tag: string, propertyId: string, required: boolean) {
    return tauri.updateTagPropertyRequired(tag, propertyId, required)
  }
  reorderTagProperties(tag: string, orderedPropertyIds: string[]) {
    return tauri.reorderTagProperties(tag, orderedPropertyIds)
  }
  getMissingRequiredProps(blockId: string, tag: string) {
    return tauri.getMissingRequiredProps(blockId, tag)
  }
  getBlockProperties(blockId: string) { return tauri.getBlockProperties(blockId) }
  setBlockProperty(blockId: string, key: string, value: string, source: string) {
    return tauri.setBlockProperty(blockId, key, value, source)
  }
  getPlacementCount(blockId: string) { return tauri.getPlacementCount(blockId) }
  getRenderingCount(blockId: string) { return tauri.getRenderingCount(blockId) }
  getReferenceCount(blockId: string) { return tauri.getReferenceCount(blockId) }
  addPropertyValue(propertyId: string, value: string, refBlockId: string | null) {
    return tauri.addPropertyValue(propertyId, value, refBlockId)
  }
  rebindPropertyValueRef(valueId: string, newRefBlockId: string, label: string) {
    return tauri.rebindPropertyValueRef(valueId, newRefBlockId, label)
  }
  removePropertyValue(valueId: string) { return tauri.removePropertyValue(valueId) }
  removeBlockProperty(blockId: string, propertyId: string) { return tauri.removeBlockProperty(blockId, propertyId) }
  addBlockProperty(blockId: string, propertyId: string) { return tauri.addBlockProperty(blockId, propertyId) }
  reorderPropertyValues(propertyId: string, valueIds: string[]) {
    return tauri.reorderPropertyValues(propertyId, valueIds)
  }
  getPropertyValueSuggestions(propertyDefId: string, query: string, excludeBlockId: string | null) {
    return tauri.getPropertyValueSuggestions(propertyDefId, query, excludeBlockId)
  }
  createPropertyDefinition(name: string, propType: string, multi: boolean) {
    return tauri.createPropertyDefinition(name, propType, multi)
  }
  updatePropertyDefinition(id: string, name: string, propType: string, multi: boolean) {
    return tauri.updatePropertyDefinition(id, name, propType, multi)
  }
  deletePropertyDefinition(id: string) { return tauri.deletePropertyDefinition(id) }
  getPropertyDefinitions() { return tauri.getPropertyDefinitions() }
  getPropertyDefinition(id: string) { return tauri.getPropertyDefinition(id) }
  getOrCreateToday() { return tauri.getOrCreateToday() }
  peekToday() { return tauri.peekToday() }
  getOrCreateDate(year: number, month: number, day: number) { return tauri.getOrCreateDate(year, month, day) }
  getCalendarTree() { return tauri.getCalendarTree() }
  getDayChildCounts(year: number, month: number) { return tauri.getDayChildCounts(year, month) }
  getBlockAncestors(blockId: string) { return tauri.getBlockAncestors(blockId) }
  getBlockBreadcrumbs(blockId: string) { return tauri.getBlockBreadcrumbs(blockId) }
  getGraphData() { return tauri.getGraphData() }
  getGraphPositions() { return tauri.getGraphPositions() }
  saveGraphPositions(positions: GraphPosition[]) { return tauri.saveGraphPositions(positions) }
  clearGraphPositions() { return tauri.clearGraphPositions() }
  setBlockKind(blockId: string, kind: BlockKind | null) { return tauri.setBlockKind(blockId, kind) }
  getSearchQuery(blockId: string) { return tauri.getSearchQuery(blockId) }
  setSearchQuery(blockId: string, query: SearchQuery) { return tauri.setSearchQuery(blockId, query) }
  executeSearchQuery(blockId: string, query: SearchQuery) {
    return tauri.executeSearchQuery(blockId, query)
  }
}

// Raw service: speaks directly to the Rust backend. Used by the history
// replay path, by the typing autosave (so each keystroke isn't recorded), and
// by callers that need to bypass history.
export const rawLocalDataService: LocalDataService = new TauriLocalDataService()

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

export const localDataService: LocalDataService = new RecordedLocalDataService(
  rawLocalDataService,
)

// Wire singletons so history replay and `record*` helpers can call the raw
// backend directly.
historyStore.setRawService(rawLocalDataService)
setRawForRecord(rawLocalDataService)
