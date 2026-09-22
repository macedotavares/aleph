/**
 * The flat, document-order result of parsing an org file.
 *
 * No tree is built here — only a `level` (star count) per block. Folding this
 * into parent/child relationships and SQLite rows happens in the desktop main
 * process, because that stage is not a pure parse: it runs eleven repair
 * passes that mutate the database. See docs/plans/a1-org-spec/README.md.
 */
export interface OrgBlock {
  /** Star count. `* Root` is level 1. */
  level: number
  /** Heading text with the supertag suffix already stripped. */
  content: string
  /** From `:ID:`. Null when the drawer omits it, or there is no drawer. */
  id: string | null
  /** From the trailing `  :a:b:` suffix, in file order. */
  tags: string[]
  /** Epoch ms from `:CREATED:`. Null on absent or unparseable. */
  createdAt: number | null
  /**
   * Raw drawer key/value pairs, reserved keys excluded, in file order.
   *
   * This MUST stay an ordered list of pairs rather than a map: repeated drawer
   * keys are the multi-value encoding, and a Record silently keeps only the
   * last value of each key.
   */
  properties: Array<[string, string]>
  /** `:SCHEMA_KEYS:` — legacy, comma-separated property NAMES. */
  schemaKeys: string[]
  /** `:SCHEMA:` — whitespace-separated property-definition UUIDs. */
  schemaIds: string[]
  /** `:TYPE:`, property definitions only. */
  propType: string | null
  /** `:MULTI:`. Strict equality with the literal "true". */
  propMulti: boolean | null
  /** `:VALUES:`, property definitions only. Absent means `freeform`. */
  propValuesMode: string | null
  /** `:SUGGEST:`. Strict inequality with the literal "false"; absent means true. */
  propSuggest: boolean | null
  /** `:REQUIRED:` on a Fields container — whitespace-separated definition ids. */
  requiredIds: string[]
  /** `:KIND:`. Empty string coerced to null. */
  kind: string | null
  /** `:QUERY:`. Raw JSON string, never parsed here. */
  queryJson: string | null
  /** `:TEMPLATE_TAG:`. */
  templateTag: string | null
  /** `:TEMPLATE_SOURCE:`. */
  templateSourceId: string | null
}

/**
 * Drawer keys that are internal to Aleph and never surface as user properties.
 *
 * Case-SENSITIVE, deliberately. Because slugify lowercases, a user property
 * named "Type" serializes as `:type:` and correctly round-trips as a user
 * property. Lowercasing both sides of this comparison would silently delete
 * every value of any property named Type, Kind, Query, Multi, Schema or
 * Created.
 */
export const RESERVED_KEYS: readonly string[] = [
  'ID',
  'CREATED',
  'SCHEMA_KEYS',
  'SCHEMA',
  'TYPE',
  'MULTI',
  'REQUIRED',
  'VALUES',
  'SUGGEST',
  'KIND',
  'QUERY',
  'TEMPLATE_TAG',
  'TEMPLATE_SOURCE',
]

/** `:KIND:` of the container holding a property definition's options. */
export const OPTIONS_KIND = 'options'

/** `:KIND:` of the container holding a tag's property bindings. */
export const FIELDS_KIND = 'fields'

/** `:KIND:` of the container holding a tag's default content. */
export const TEMPLATE_KIND = 'template'

export const ROOT_BLOCK_ID = '00000000-0000-0000-0000-000000000001'
export const LIBRARY_BLOCK_ID = '00000000-0000-0000-0000-000000000002'
export const DAYS_BLOCK_ID = '00000000-0000-0000-0000-000000000003'
export const TAGS_BLOCK_ID = '00000000-0000-0000-0000-000000000004'
export const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005'
export const FAVORITES_BLOCK_ID = '00000000-0000-0000-0000-000000000006'

/** Blocks that always get an `:ID:` drawer regardless of link status. */
export const ANCHOR_IDS: readonly string[] = [
  ROOT_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  FAVORITES_BLOCK_ID,
]
