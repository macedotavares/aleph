export const ROOT_BLOCK_ID = '00000000-0000-0000-0000-000000000001'
export const LIBRARY_BLOCK_ID = '00000000-0000-0000-0000-000000000002'
export const DAYS_BLOCK_ID = '00000000-0000-0000-0000-000000000003'
export const TAGS_BLOCK_ID = '00000000-0000-0000-0000-000000000004'
export const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005'
export const FAVORITES_BLOCK_ID = '00000000-0000-0000-0000-000000000006'
/** The configuration home. Owns the Tags and Properties anchors. */
export const SCHEMA_BLOCK_ID = '00000000-0000-0000-0000-000000000007'

export const ANCHOR_BLOCK_IDS: ReadonlySet<string> = new Set([
  ROOT_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  SCHEMA_BLOCK_ID,
])

/**
 * Anchors that structure the tree and are never a view of their own.
 *
 * Both are containers the user never navigates to: Root holds the whole
 * workspace, Schema holds Tags and Properties. Ancestor paths drop them, so a
 * tag block's path stays `[Tags]` and the section root stays the Tags anchor.
 * Leaving Schema in would make it the `rootId` of every tag page reached from
 * a search result, and the outliner would open rooted one level too high.
 */
export const NON_NAVIGABLE_ANCHOR_IDS: ReadonlySet<string> = new Set([
  ROOT_BLOCK_ID,
  SCHEMA_BLOCK_ID,
])

export const PRIMITIVE_TYPES = [
  'text',
  'url',
  'image',
  'number',
  'date',
  'location',
  'file',
  'boolean',
] as const
