export type PrimitiveType =
  | 'text'
  | 'url'
  | 'image'
  | 'number'
  | 'date'
  | 'location'
  | 'file'
  | 'boolean'

export interface Block {
  id: string           // UUID v4
  content: string
  type: PrimitiveType | null
  createdAt: number    // Unix ms
  updatedAt: number
}

export interface Placement {
  id: string
  blockId: string
  parentId: string | null
  position: string     // fractional index key (lexicographic string)
  createdAt: number
}

export interface BlockWithPlacement {
  block: Block
  placement: Placement
}

export interface BlockTag {
  blockId: string
  tag: string
  createdAt: number
}

export type PropertySource = 'tag' | 'adhoc'

export interface BlockProperty {
  id: string
  blockId: string
  key: string
  value: string
  source: PropertySource
  createdAt: number
  updatedAt: number
}

export interface TrashEntry {
  blockId: string
  trashedAt: number
}
