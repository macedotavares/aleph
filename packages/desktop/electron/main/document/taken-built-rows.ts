// A take's built rows (docs/plans/built-text.md, D10): a built row's record
// holds its typed text as its text, beside `textBy` (the file's `:TEXT_BY:`,
// the building tag by its id) and `typed` (the `:TEXT:` a stopped row keeps).
// Its built text is no part of the record: each computer builds its own, so
// two never record two built texts for one row, and a build never leaves a
// lost-text copy.
//
// The applier keeps the text of a row built here whose record's text is its
// typed text, and once the rows, their tags and the settings are written,
// settles the lines by the rule a load reads the files by (`settleBuiltRows`,
// D6): a written row from its record, read as the keys its file would hold,
// and the rows the tags written build or built from their lines as they
// stand. A row whose typed text changed is built at the next drain (stage 3).

import type { Database } from 'better-sqlite3'
import { headingHash } from '@aleph/org'
import { statement } from '../db/statements.js'
import { formulaCarriers, settleBuiltRows, tagsAsIndexed, type BuiltKeys } from '../services/built-rows.js'
import type { BlockRecord } from './reader.js'

export class TakenBuiltRows {
  /** The written rows with a line here, and whether building stopped on each. */
  private readonly lines: ReadonlyMap<string, boolean>

  constructor(
    private readonly db: Database,
    private readonly written: ReadonlyMap<string, BlockRecord>,
  ) {
    const rows = statement(db, 'SELECT block_id, stopped FROM built_rows WHERE block_id IN (SELECT value FROM json_each(?))', { raw: true }).all(
      JSON.stringify([...written.keys()]),
    ) as Array<[string, number]>
    this.lines = new Map(rows.map(([id, stopped]) => [id, stopped === 1]))
  }

  /** Whether the row keeps its text, the built text: built here, and its record's text its typed text. */
  keeps(id: string): boolean {
    return this.lines.get(id) === false && this.written.get(id)?.own['textBy'] !== 'typed'
  }

  /**
   * Each written row's line settled from its record, its text and its
   * `typed` with their labels filled (`fill`), and the rows the tags of
   * `tags` build or built, from their lines.
   */
  settle(fill: (text: string) => string, tags: Iterable<string>): void {
    const db = this.db
    const carriers = formulaCarriers(db, [...this.written.keys()])
    const pending = new Map<string, BuiltKeys>()
    for (const [id, rec] of this.written) {
      if (rec.own['textBy'] !== undefined || carriers.has(id) || this.lines.has(id)) pending.set(id, this.keysOf(id, rec, fill))
    }
    const touched = [...pending.keys(), ...tags]
    if (touched.length > 0) settleBuiltRows(db, pending, touched, tagsAsIndexed(db))
  }

  /** A written row's record read as the keys its file would hold (D5), against its heading as it stands. */
  private keysOf(id: string, rec: BlockRecord, fill: (text: string) => string): BuiltKeys {
    const by = rec.own['textBy']
    const typed = rec.own['typed']
    if (by === 'typed') return { typed: typeof typed === 'string' ? fill(typed) : null, hash: null, by }
    const contentOf = statement(this.db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
    const text = fill(String(rec.own['text'] ?? ''))
    // The heading as it stands: the text kept, or the record's typed text, which a build follows.
    const heading = (contentOf.get(id) as string | undefined) ?? text
    const tag = typeof by === 'string' ? (contentOf.get(by) as string | undefined) : undefined
    return { typed: text, hash: headingHash(heading), by: tag === undefined ? null : `#${tag}` }
  }
}
