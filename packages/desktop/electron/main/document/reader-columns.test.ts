// What the document must carry (test audit MC6, docs/engine.md, Devices in
// step): a table, column or rule the files gain joins the reader, or this
// file names why it does not. A column added to `blocks`, or a table added
// to the index, that is on no list here fails the first case, the way
// trash-view.test.ts holds `GONE_KEYS`.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { markTakenOut, unmarkTakenOut } from '../db/shared-rows.js'
import type { Database as Db } from 'better-sqlite3'
import { OWN, SETTINGS } from './reader.js'
import { DocumentTriggers } from './triggers.js'

/** The columns of `blocks` the reader keeps outside `OWN`, each with its reason. */
const BLOCK_COLUMNS_OUTSIDE_OWN: Record<string, string> = {
  id: "the record's key",
  content: "the record's text, with the labels that follow their node left out",
  type: 'a trigger derives it from the text',
  template_tag: "the record's templateTag, a tag by its id",
}

/** The settings tables the document keeps, by name: a row of `SETTINGS` added or removed changes this list. */
const SETTINGS_TABLES = [
  'asset_widths',
  'block_search_queries',
  'block_trails',
  'block_views',
  'cover_positions',
  'graph_node_positions',
  'org_preamble',
  'property_definitions',
  'shared_stays',
  'shared_stays_ended',
  'shared_taken_out',
  'tag_children',
  'tag_clippings',
  'tag_colors',
  'tag_extends',
  'tag_field_settings',
  'tag_properties',
  'tag_tasks',
  'tag_text_formulas',
  'trash',
  'workspace_settings',
]

/** The tables the reader reads a block's own facts from, outside `SETTINGS`. */
const READ_PER_BLOCK: Record<string, string> = {
  blocks: 'the record, its own facts',
  placements: "the record's places",
  block_places: "the record's places, as the Library's mark and the clones' written place",
  block_tags: "the record's tags",
  block_properties: "the record's fields",
  block_property_values: "the record's field values",
  block_hidden_fields: "the record's hidden fields",
  block_template_declines: "the record's Template rows taken out",
  built_rows: "a built row's text, its typed text, beside its :TEXT_BY: and the :TEXT: a stopped row keeps (docs/plans/built-text.md, D10)",
}

/** The tables a load of the files rebuilds or the index keeps for itself, each with its reason. */
const DERIVED: Record<string, string> = {
  aleph_file_state: 'the writer: the files it last wrote, by hash',
  block_links: 'built from the text of the rows',
  builds_owed: 'a queue of rows and tags whose text to build (docs/plans/built-text.md, D9)',
  count_changes: 'the kept counts: a queue the triggers fill',
  day_rows: 'the calendar days holding rows, derived from placements',
  day_rows_pending: 'a queue of days to recount',
  effective_tag_properties: "each tag's properties through the tags it extends, derived from tag_lineage and tag_properties",
  fields_owed: 'a queue of fields to settle',
  file_nodes: 'built from the files and their links',
  graph_chunks: "the Graph's kept layout, rebuilt from the rows",
  graph_dates: 'the Graph, derived',
  graph_days: 'the Graph, derived',
  graph_edges: 'the Graph, derived',
  graph_folded: 'the Graph, derived',
  graph_free: 'the Graph, derived',
  graph_layout: 'the Graph, derived',
  graph_nodes: 'the Graph, derived',
  graph_pending: 'a queue of Graph changes',
  graph_tags: 'the Graph, derived',
  graph_unplaced: 'the Graph, derived',
  index_zone: "the zone the index's times were read in",
  labels_behind: 'a queue of labels to follow their node',
  labels_behind_names: 'a queue of labels to follow their node',
  shared_trash_waiting: "the Trash's entries of a node someone else shared, waiting for its rows after a rebuild, this computer's own (local-state.ts)",
  labels_waiting: "a queue of labels waiting for a rename to rest, this computer's own, kept through a crash and a rebuild (local-state.ts)",
  list_rows: "the lists' counts, derived from placements",
  org_file_state: "the load's record of each file",
  org_files: "the writer's copy of each file",
  org_files_ahead: 'a queue of files to write',
  org_files_outside: 'the mark each file last came in with from outside Aleph',
  org_unwritten: 'a queue of rows to write',
  pin_changes: 'a queue of Map pin changes',
  place_notes: 'the Map, derived from the rows made in a place',
  place_pins: 'the Map, derived from the rows made in a place',
  private_places: "a shared node's places for nodes this person lacks, derived from the shared files and documents",
  search_dictionary: 'the search words, derived',
  search_fts_paused: 'the search index, paused during a large write',
  search_words: 'the search words, derived',
  search_words_config: 'the search words, derived',
  search_words_data: 'the search words, derived',
  search_words_docsize: 'the search words, derived',
  search_words_idx: 'the search words, derived',
  shared_blocks:
    "the blocks a shared node's file writes, derived from the places under the Shared node; the node's own document carries them (docs/plans/shared-node.md, D5)",
  shared_nodes:
    "what this computer's sharing service read of each shared node (its role, whether its document is here); the stays the person holds are in shared_stays, which the document keeps",
  shared_rooms: 'what this computer holds of each room; the take writes it from `shared_stays`',
  tag_carriers: 'the tags in use, derived from block_tags',
  tag_lineage: 'each live tag with the tags it extends, derived from tag_extends',
  value_fields: 'which fields name each node, derived from the values',
}

/**
 * Tables the document will carry and doesn't yet, each with the work that brings it in. A table here is a gap in
 * devices in step, written down: one taken from another computer leaves the index apart from a load until it goes.
 */
const NOT_YET: Record<string, string> = {}

const columnsOf = (db: Db, table: string): string[] => db.prepare(`SELECT name FROM pragma_table_info('${table}')`).pluck().all() as string[]

/** What the index holds that no list names: a column of `blocks`, or a table. Empty while every one is held. */
function unaccounted(db: Db): string[] {
  const out: string[] = []
  const own = new Set(OWN.map(([column]) => column))
  for (const column of columnsOf(db, 'blocks')) {
    if (!own.has(column) && !(column in BLOCK_COLUMNS_OUTSIDE_OWN)) out.push(`blocks.${column}`)
  }
  const named = new Set([...SETTINGS.map((t) => t.table), ...Object.keys(READ_PER_BLOCK), ...Object.keys(DERIVED), ...Object.keys(NOT_YET)])
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").pluck().all() as string[]
  for (const table of tables) if (!named.has(table)) out.push(table)
  return out.sort()
}

let dir: string
let db: Db
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-reader-columns-'))
  db = openDatabase(dir)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe("the reader holds the index's columns and tables", () => {
  it('names every column of blocks and every table, in a list or with its reason', () => {
    expect(unaccounted(db)).toEqual([])
  })

  it('fails the day a column joins blocks, or a table joins the index, on no list', () => {
    db.exec('ALTER TABLE blocks ADD COLUMN pinned_at INTEGER')
    db.exec('CREATE TABLE block_stars (block_id TEXT PRIMARY KEY)')
    expect(unaccounted(db)).toEqual(['block_stars', 'blocks.pinned_at'])
  })

  it('keeps the settings tables as listed here, each one in the index', () => {
    expect(SETTINGS.map((t) => t.table).sort()).toEqual(SETTINGS_TABLES)
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[])
    const listed = [...SETTINGS_TABLES, ...Object.keys(READ_PER_BLOCK), ...Object.keys(DERIVED), ...Object.keys(NOT_YET)]
    expect(listed.filter((table) => !tables.has(table))).toEqual([])
  })

  it('names a take-out for the workspace’s document when it is marked and when the mark goes', () => {
    const triggers = new DocumentTriggers(db)
    triggers.install()
    markTakenOut(db, 'id-trip', 'id-ferry', 1)
    expect([...triggers.drain()]).toEqual([['s:shared_taken_out', new Set(['id-trip'])]])
    unmarkTakenOut(db, 'id-trip', 'id-ferry')
    expect([...triggers.drain()]).toEqual([['s:shared_taken_out', new Set(['id-trip'])]])
    triggers.uninstall()
  })

  it("keeps every column of blocks in OWN, but the ones named, and keeps OWN's columns in blocks", () => {
    const columns = new Set(columnsOf(db, 'blocks'))
    const listed = [...OWN.map(([column]) => column), ...Object.keys(BLOCK_COLUMNS_OUTSIDE_OWN)]
    expect(listed.filter((column) => !columns.has(column))).toEqual([])
  })
})
