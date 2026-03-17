import type { Block, BlockWithPlacement, Placement } from '@aleph/shared'
import * as tauri from '../lib/tauri.js'

// Interface — hooks program against this, never against tauri.ts directly.
export interface LocalDataService {
  getBlock(id: string): Promise<Block>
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
  ): Promise<Placement>
  movePlacement(
    placementId: string,
    newParentId: string | null,
    newPosition: string,
  ): Promise<Placement>
  getBacklinks(blockId: string): Promise<BlockWithPlacement[]>
  trashBlock(blockId: string): Promise<void>
  restoreBlock(blockId: string): Promise<void>
  listTrash(): Promise<Block[]>
}

class TauriLocalDataService implements LocalDataService {
  getBlock(id: string) {
    return tauri.getBlock(id)
  }
  createBlock(
    content: string,
    blockType: string | null,
    parentId: string | null,
    position: string,
  ) {
    return tauri.createBlock(content, blockType, parentId, position)
  }
  updateBlock(id: string, content: string, blockType: string | null) {
    return tauri.updateBlock(id, content, blockType)
  }
  getChildren(parentId: string | null) {
    return tauri.getChildren(parentId)
  }
  createPlacement(blockId: string, parentId: string | null, position: string) {
    return tauri.createPlacement(blockId, parentId, position)
  }
  movePlacement(placementId: string, newParentId: string | null, newPosition: string) {
    return tauri.movePlacement(placementId, newParentId, newPosition)
  }
  getBacklinks(blockId: string) {
    return tauri.getBacklinks(blockId)
  }
  trashBlock(blockId: string) {
    return tauri.trashBlock(blockId)
  }
  restoreBlock(blockId: string) {
    return tauri.restoreBlock(blockId)
  }
  listTrash() {
    return tauri.listTrash()
  }
}

export const localDataService: LocalDataService = new TauriLocalDataService()
