import type { Block, BlockWithPlacement, Placement } from './block.js'

// Tauri IPC input/output payload types (mirrors Rust structs)

export interface CreateBlockInput {
  content: string
  type?: string | null
}

export interface CreateBlockOutput {
  block: Block
  placement: Placement
}

export interface UpdateBlockInput {
  id: string
  content: string
  type?: string | null
}

export interface GetChildrenInput {
  parentId: string | null
}

export interface CreatePlacementInput {
  blockId: string
  parentId: string | null
  position: number
}

export interface MovePlacementInput {
  placementId: string
  newParentId: string | null
  newPosition: number
}
