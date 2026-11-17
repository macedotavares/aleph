import { PROPERTY_TYPE_CAPABILITIES, type PrimitiveType } from '@aleph/shared'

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
  // A type this build doesn't know (a typo in Emacs) is kept as written and
  // works as Free does (`capabilitiesFor`): it draws Free's glyph too.
  if (fieldType !== null) return fieldType in PROPERTY_TYPE_CAPABILITIES ? `field-${fieldType}` : 'field-free'
  return isClone ? 'diamond' : 'dot'
}

/**
 * Whether the glyph is drawn in 1px lines. The dot and the diamond are
 * solid; the others draw one ink step up so they read at the same weight.
 */
export function isLineGlyph(glyph: BulletGlyph): boolean {
  return glyph !== 'dot' && glyph !== 'diamond'
}
