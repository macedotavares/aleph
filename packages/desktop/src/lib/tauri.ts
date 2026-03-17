import { invoke } from '@tauri-apps/api/core'
import type {
  Block,
  BlockTag,
  BlockWithPlacement,
  Placement,
} from '@aleph/shared'

// Typed invoke wrappers matching Tauri commands.
// Components and hooks never call invoke directly — only this module does.

export async function getOrgPath(): Promise<string> {
  return invoke<string>('get_org_path')
}

export async function getBlock(id: string): Promise<Block> {
  return invoke<Block>('get_block', { id })
}

export async function createBlock(
  content: string,
  blockType: string | null,
  parentId: string | null,
  position: string,
): Promise<BlockWithPlacement> {
  return invoke<BlockWithPlacement>('create_block', {
    content,
    blockType,
    parentId,
    position,
  })
}

export async function updateBlock(
  id: string,
  content: string,
  blockType: string | null,
): Promise<Block> {
  return invoke<Block>('update_block', { id, content, blockType })
}

export async function getChildren(
  parentId: string | null,
): Promise<BlockWithPlacement[]> {
  return invoke<BlockWithPlacement[]>('get_children', { parentId })
}

export async function createPlacement(
  blockId: string,
  parentId: string | null,
  position: string,
): Promise<Placement> {
  return invoke<Placement>('create_placement', { blockId, parentId, position })
}

export async function movePlacement(
  placementId: string,
  newParentId: string | null,
  newPosition: string,
): Promise<Placement> {
  return invoke<Placement>('move_placement', {
    placementId,
    newParentId,
    newPosition,
  })
}

export async function getBacklinks(
  blockId: string,
): Promise<BlockWithPlacement[]> {
  return invoke<BlockWithPlacement[]>('get_backlinks', { blockId })
}

export async function trashBlock(blockId: string): Promise<void> {
  return invoke<void>('trash_block', { blockId })
}

export async function restoreBlock(blockId: string): Promise<void> {
  return invoke<void>('restore_block', { blockId })
}

export async function listTrash(): Promise<Block[]> {
  return invoke<Block[]>('list_trash')
}

export async function getBlockTags(blockId: string): Promise<BlockTag[]> {
  return invoke<BlockTag[]>('get_block_tags', { blockId })
}

export async function addTag(blockId: string, tag: string): Promise<void> {
  return invoke<void>('add_tag', { blockId, tag })
}

export async function removeTag(blockId: string, tag: string): Promise<void> {
  return invoke<void>('remove_tag', { blockId, tag })
}

export async function searchBlocks(query: string): Promise<BlockWithPlacement[]> {
  return invoke<BlockWithPlacement[]>('search_blocks', { query })
}
