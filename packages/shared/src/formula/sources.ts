// The lists a formula reads from the graph, by key (FX6,
// docs/plans/fx6-nodes-and-lists.md D13): `refs:<id>`, `refs:<id> <def>`,
// `links:<id>`, `places:<id>`, `descendants:<id>`, `ancestors:<id>`. A node's
// rows keep the node's id as their key, so the world's `rows(key)` takes
// either, and a formula's reads record a graph list as they record a list of
// rows. A block's id holds no colon and no space: a key is never an id.

import type { FormulaSource } from '../types/formula.js'

const KINDS: ReadonlyArray<FormulaSource['kind']> = ['refs', 'links', 'places', 'descendants', 'ancestors']

/** The key a source's list is read and kept by. */
export function sourceKey(source: FormulaSource): string {
  const field = source.kind === 'refs' && source.field !== undefined ? ` ${source.field}` : ''
  return `${source.kind}:${source.of}${field}`
}

/** The source a key names; null for a node's id, whose list is its rows. */
export function sourceOf(key: string): FormulaSource | null {
  const colon = key.indexOf(':')
  const kind = colon < 0 ? undefined : KINDS.find((k) => k.length === colon && key.startsWith(k))
  if (kind === undefined) return null
  const space = key.indexOf(' ', colon + 1)
  const of = key.slice(colon + 1, space < 0 ? undefined : space)
  if (of === '') return null
  if (space < 0) return { kind, of }
  // Only the nodes naming a node take a property, one.
  const field = key.slice(space + 1)
  return kind === 'refs' && field !== '' && !field.includes(' ') ? { kind, of, field } : null
}

/** Whether a key names a list read from the graph. */
export function isSourceKey(key: string): boolean {
  return sourceOf(key) !== null
}

/**
 * The key of a node's values of one property, every one in order (backlog
 * #31, FX6 §13's row): `values:<holder> <def>`. The evaluator asks a world
 * for it where a list is taken on one node's own property (`across`), and a
 * world that answers it gives the values of a property holding several; a
 * property with one value or none, or one set by something, gives no list,
 * and its one value stands. It names no graph list: `sourceOf` reads it as
 * none, and no keeper keeps a list under it.
 */
export function valuesKey(holder: string, def: string): string {
  return `values:${holder} ${def}`
}

/** The holder and the property a values key names; null for any other key. */
export function valuesKeyOf(key: string): { readonly holder: string; readonly def: string } | null {
  if (!key.startsWith('values:')) return null
  const space = key.indexOf(' ', 7)
  const holder = key.slice(7, space < 0 ? 7 : space)
  const def = space < 0 ? '' : key.slice(space + 1)
  return holder === '' || def === '' || def.includes(' ') ? null : { holder, def }
}

/**
 * The columns Aleph keeps of every node (D16), read through the world's
 * `field` and `across` as a property is, each by a reserved id: `@day`, the
 * Calendar day a node sits in, which DAYOF reads (D17). A property's id is
 * its definition's block's, which holds no `@`: a built-in id is never one.
 */
export const BUILT_IN_FIELDS = { day: '@day' } as const

const BUILT_IN_IDS: ReadonlySet<string> = new Set(Object.values(BUILT_IN_FIELDS))

/** Whether a field's id names a built-in column. */
export function isBuiltInField(field: string): boolean {
  return BUILT_IN_IDS.has(field)
}
