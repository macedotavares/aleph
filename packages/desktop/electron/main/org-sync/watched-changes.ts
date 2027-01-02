// What the org writer's temporary triggers record (`./org-writer.ts`, `install`): the temporary tables they write
// into, the tables of the index they watch with the ids each row of one names, and when an update counts.

import type { Database } from 'better-sqlite3'
import { quoteIdent } from '../db/sql.js'

/** Blocks whose rows, places, values or lists changed. */
export const CHANGES = 'temp.org_changes'
/** Parents whose child lists changed. */
export const PARENTS = 'temp.org_changed_parents'
/** The tables read whole that changed: they name no block, and stale the file. */
export const GLOBALS = 'temp.org_changed_globals'
/** Blocks whose places or trash entry changed: what lies under them may be written elsewhere now. */
export const MOVED = 'temp.org_moved'
/** Blocks into or out of the trash: their links stop or start counting. */
export const TRASHED = 'temp.org_trashed'
/** Blocks whose links in changed: a value written on its line reads them, and so does an empty date. */
export const LINKED = 'temp.org_linked'
/** Blocks whose creation time changed, with the old one: a Library page's month file. */
export const REDATED = 'temp.org_redated'

type Into = typeof CHANGES | typeof PARENTS | typeof MOVED | typeof TRASHED | typeof LINKED

/**
 * The tables the files read per block, and the ids a row names: the block it
 * belongs to, a value's holder and target, a placement's block and, as a
 * list that changed, its parent; and what else each says about a block
 * elsewhere. The small tables read whole (the tags' bindings, the preamble)
 * name no block.
 */
type Named = readonly [expr: string, into: Into]
export const WATCHED: ReadonlyArray<readonly [table: string, ids: (row: 'new' | 'old') => Named[]]> = [
  [
    'blocks',
    (r) => [
      [`${r}.id`, CHANGES],
      [`${r}.template_source_id`, LINKED],
    ],
  ],
  [
    'trash',
    (r) => [
      [`${r}.block_id`, CHANGES],
      [`${r}.block_id`, MOVED],
      [`${r}.block_id`, TRASHED],
    ],
  ],
  [
    'placements',
    (r) => [
      [`${r}.block_id`, CHANGES],
      [`${r}.parent_id`, PARENTS],
      [`${r}.block_id`, MOVED],
    ],
  ],
  [
    'private_places',
    (r) => [
      [`${r}.block_id`, CHANGES],
      [`${r}.parent_id`, PARENTS],
      [`${r}.block_id`, MOVED],
    ],
  ],
  ['block_tags', (r) => [[`${r}.block_id`, CHANGES]]],
  ['block_search_queries', (r) => [[`${r}.block_id`, CHANGES]]],
  [
    'block_trails',
    (r) => [
      [`${r}.block_id`, CHANGES],
      [`${r}.from_id`, LINKED],
      [`${r}.to_id`, LINKED],
    ],
  ],
  ['block_properties', (r) => [[`${r}.block_id`, CHANGES]]],
  ['block_hidden_fields', (r) => [[`${r}.block_id`, CHANGES]]],
  ['block_template_declines', (r) => [[`${r}.block_id`, CHANGES]]],
  ['block_views', (r) => [[`${r}.block_id`, CHANGES]]],
  // A built row's keys (docs/plans/built-text.md, D5).
  ['built_rows', (r) => [[`${r}.block_id`, CHANGES]]],
  [
    'block_property_values',
    (r) => [
      [`(SELECT block_id FROM main.block_properties WHERE id = ${r}.property_id)`, CHANGES],
      [`${r}.ref_block_id`, CHANGES],
      // A node with no row of its own stands in its fields: they are its places, and its heading's (#1930).
      [`(SELECT ${r}.ref_block_id WHERE NOT EXISTS (SELECT 1 FROM main.placements WHERE block_id = ${r}.ref_block_id AND parent_id IS NOT NULL))`, MOVED],
    ],
  ],
  ['block_links', (r) => [[`${r}.target`, LINKED]]],
  ['property_definitions', (r) => [[`${r}.id`, CHANGES]]],
  // A tag's settings are written on its heading, and say whether a tag
  // block the files leave out holds rows (`recordOrgFiles`).
  ['tag_colors', (r) => [[`${r}.tag_id`, CHANGES]]],
  [
    'tag_extends',
    (r) => [
      [`${r}.tag_id`, CHANGES],
      [`${r}.parent_id`, CHANGES],
    ],
  ],
  ['tag_tasks', (r) => [[`${r}.tag_id`, CHANGES]]],
  ['tag_clippings', (r) => [[`${r}.tag_id`, CHANGES]]],
  ['tag_text_formulas', (r) => [[`${r}.tag_id`, CHANGES]]],
  [
    'tag_children',
    (r) => [
      [`${r}.tag_id`, CHANGES],
      [`${r}.child_id`, CHANGES],
    ],
  ],
  // A field's heading and switch per tag, on the definition's drawer (docs/plans/inverse-by-tag.md).
  ['tag_field_settings', (r) => [[`${r}.property_id`, CHANGES]]],
  // Whose a shared node is decides where its heading goes, so a change of it renders the node's files again
  // (docs/plans/network-1-people.md, 1b.1).
  [
    'shared_rooms',
    (r) => [
      [`${r}.node_id`, CHANGES],
      [`${r}.node_id`, MOVED],
    ],
  ],
]
/** The tables read whole at every save that name no block: the tags' bindings and the preamble. */
export const READ_WHOLE = ['tag_properties', 'org_preamble'] as const
export const EVENTS = ['insert', 'update', 'delete'] as const

/**
 * An update's condition: a column changed. One that writes what was there records nothing.
 *
 * A property row's key is its definition's name, and a live definition's
 * property heading reads the definition's: a rename moves every holder's key
 * at once, and their headings catch up by steps (v44,
 * docs/plans/fields-as-rows.md, decision 7). The row's time is written
 * nowhere. So a key moves its holder's file only for a key no live
 * definition names.
 */
export function whenChanged(db: Database, table: string): string {
  const columns = db.prepare(`SELECT name FROM pragma_table_info(?, 'main')`).pluck().all(table) as string[]
  const moved = (names: readonly string[]) => names.map((c) => `old."${quoteIdent(c)}" IS NOT new."${quoteIdent(c)}"`).join(' OR ')
  // A built row's file writes its line's tag, typed text and stop; where the typed text stands is the windows' (D11).
  if (table === 'built_rows') return `WHEN ${moved(['block_id', 'tag_id', 'typed', 'stopped'])}`
  if (table !== 'block_properties') return `WHEN ${moved(columns)}`
  return (
    `WHEN ${moved(columns.filter((c) => c !== 'key' && c !== 'updated_at'))} OR (old."key" IS NOT new."key" AND (new.property_id IS NULL ` +
    'OR NOT EXISTS (SELECT 1 FROM main.property_definitions d WHERE d.id = new.property_id) ' +
    'OR EXISTS (SELECT 1 FROM main.trash t WHERE t.block_id = new.property_id)))'
  )
}
