import type { PrimitiveType } from '@aleph/shared'

// Which shape a row's bullet draws. The shape says what the block is: a
// node (a dot, or a diamond when this row is one of its clones), a search
// node, a tag, or a field, drawn by its type. Tags, fields and search nodes
// show no clone form: the distinction confused more than it told there, so
// only a plain node carries it. Drawn by `BulletShape`.
export type BulletGlyph =
  | 'dot'
  | 'diamond'
  | 'search'
  | 'tag'
  | `field-${PrimitiveType}`

export interface BulletGlyphInput {
  isSearch: boolean
  isTag: boolean
  /** The definition's type when the block is a field; null otherwise, or while it is not known yet. */
  fieldType: PrimitiveType | null
  isClone: boolean
}

export function bulletGlyphFor({ isSearch, isTag, fieldType, isClone }: BulletGlyphInput): BulletGlyph {
  if (isSearch) return 'search'
  if (isTag) return 'tag'
  if (fieldType !== null) return `field-${fieldType}`
  return isClone ? 'diamond' : 'dot'
}
