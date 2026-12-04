// A drawer's keys and values read into a block's fields, alike for a load
// reading the files (`org-sync/load.ts`) and a paste reading its text
// (`paste-rows.ts`). Each reads the definitions and the bindings itself,
// and writes the rows through its own statements.

import { randomUUID } from 'node:crypto'
import { buildPropertySlugIndex, parsePropertyValues, resolveDrawerKey } from '@aleph/org'
import { stripOrgLinks } from './placements.js'
import { fieldRowId } from './tag-fields.js'

/** What resolves a drawer key to a field, read from the definitions and bindings. */
export interface FieldLookups {
  propDefIds: Set<string>
  propDefNames: Map<string, string>
  propSlugToIds: Map<string, string[]>
  tagPropSet: Set<string>
}

/** The lookups from the definitions' ids, their names by id, and the bindings, as their reader found them. */
export function fieldLookups(propDefIds: Set<string>, propDefNames: Map<string, string>, bindings: Array<{ tag: string; property_id: string }>): FieldLookups {
  const propSlugToIds = buildPropertySlugIndex([...propDefNames].map(([id, name]) => ({ id, name })))
  const tagPropSet = new Set(bindings.map((r) => `${r.tag}|${r.property_id}`))
  return { propDefIds, propDefNames, propSlugToIds, tagPropSet }
}

/**
 * A drawer's values grouped by key, in the order the keys first come:
 * Aleph writes one line per value, and a line typed in Emacs may hold
 * several links. Merging across lines is what stops a
 * UNIQUE(property_id, position) violation from dropping everything after
 * the first.
 */
export function groupDrawerValues(properties: ReadonlyArray<readonly [string, string]>): Array<[string, Array<[string, string | null]>]> {
  const grouped = new Map<string, Array<[string, string | null]>>()
  for (const [key, rawValue] of properties) {
    const parsed = parsePropertyValues(rawValue)
    const list = grouped.get(key)
    if (list !== undefined) list.push(...parsed)
    else grouped.set(key, parsed)
  }
  return [...grouped]
}

/** A drawer key's field row, as its writer stores it. */
export interface DrawerFieldRow {
  /** The row's id: a defined field's is the one its empty field reads under, so it holds across a rebuild (`fieldRowId`). */
  id: string
  /** The definition's name, or the key as written when it names none. */
  key: string
  /** The values' text, a link's label in place of the link. */
  value: string
  /** `tag` when a tag of the block binds the definition. */
  source: 'tag' | 'adhoc'
  propertyId: string | null
}

/** The row `key`'s `values` (at least one) make on `blockId`, which carries `tags`. */
export function drawerFieldRow(
  lookups: FieldLookups,
  blockId: string,
  key: string,
  tags: readonly string[],
  values: ReadonlyArray<[string, string | null]>,
): DrawerFieldRow {
  const propertyId = resolveDrawerKey(key, lookups.propDefIds, lookups.propSlugToIds)
  const source = propertyId !== null && tags.some((tag) => lookups.tagPropSet.has(`${tag}|${propertyId}`)) ? 'tag' : 'adhoc'
  const value = values.map(([v, r]) => (r === null ? stripOrgLinks(v) : v)).join(', ')
  const name = propertyId !== null ? (lookups.propDefNames.get(propertyId) ?? key) : key
  const id = propertyId !== null ? fieldRowId(blockId, propertyId) : randomUUID()
  return { id, key: name, value, source, propertyId }
}
