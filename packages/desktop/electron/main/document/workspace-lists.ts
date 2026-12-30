// The workspace's rules for a list the applier writes (EA13b; D1 of docs/plans/shared-node.md):
// a place comes in as a row of the places table and goes out deleted. A parent the index
// doesn't hold waits for the import that brings it, but a day another device made, which
// is made from its date (#2073). A shared block's rows are its node's document's to place
// (D5, `adopt-shared.ts`). The Calendar's, a year's and a month's lists keep the years,
// months and days the files leave out that something under them holds, and stand in date
// order. How the stretch that differs is written is `list-places.ts`'.

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, DOCUMENT_ROOTS, dateOfId, generateNKeysBetween, present, type DocumentEntry } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { dateInPlace } from '../services/calendar-dates.js'
import { sortCalendar } from '../services/calendar-blocks.js'
import { ownRowsListed } from './adopt-shared.js'
import { sameEntries } from './doc-read.js'
import type { ListInto, ListRead, ListRules, PlaceRow } from './list-places.js'
import type { DocumentReader } from './reader.js'

/** The Calendar's, a year's or a month's list in date order, its places the files leave out among them. */
export function inDateOrder(db: Database, reader: DocumentReader, parent: string): void {
  const depth = parent === DAYS_BLOCK_ID ? 0 : reader.calendarDepth(parent)
  if (depth !== null && depth < 3) sortCalendar(db, [{ parentId: parent, depth: depth + 1 }])
}

export class WorkspaceLists implements ListRules {
  constructor(
    private readonly db: Database,
    private readonly reader: DocumentReader,
  ) {}

  begin(lists: Iterable<string>): string[] {
    return [...lists]
  }

  /**
   * `parent`'s list as the document holds it, each block once, against the
   * index's. A year, month or day the document's list leaves out that
   * something under it holds here keeps its place too, into `stays`, where
   * the document's list left it out: the other device emptied it as this one
   * gave it a row, and the translator writes it again (EA13d's probe). An
   * entry whose block the index doesn't hold yet waits for the import that
   * brings it, its block in `awaited` (#111).
   */
  read(parent: string, entries: readonly DocumentEntry[], into: ListInto): ListRead | 'same' | 'waiting' {
    const { placed, stays, awaited } = into
    const absent = this.absent(parent, entries, awaited)
    if (absent !== null) return absent
    // A shared block's rows are its node's document's to place (D5, `adopt-shared.ts`).
    if (parent !== DOCUMENT_ROOTS && this.reader.inSharedNode(parent)) return ownRowsListed(this.db, this.reader, entries, placed)
    const { target, waiting } = this.targetOf(entries, awaited)
    const visible = this.reader.list(parent)
    if (sameEntries(visible, target)) return waiting ? 'waiting' : 'same'
    this.calendarStays(parent, visible, target, stays)
    // The blocks that come into the list or leave it.
    const had = new Set(visible.map((e) => e.b))
    const wants = new Set(target.map((e) => e.b))
    for (const b of had) if (!wants.has(b)) placed.add(b)
    for (const b of wants) if (!had.has(b)) placed.add(b)
    const pid = parent === DOCUMENT_ROOTS ? null : parent
    const rows = (
      pid === null
        ? statement(this.db, 'SELECT id, block_id, position, is_reference FROM placements WHERE parent_id IS NULL').all()
        : statement(this.db, 'SELECT id, block_id, position, is_reference FROM placements WHERE parent_id = ?').all(pid)
    ) as PlaceRow[]
    return { pid, target, visible, rows, stays, waiting }
  }

  /**
   * A parent the index doesn't hold: a day another device made and left
   * out of the files (its rows went to the trash before this computer took
   * it) is made from its date, under the year and the month the document
   * holds (`dateInPlace`, #2073); anything else waits for the import that
   * brings it. Null for a parent the index holds, or holds now.
   */
  private absent(parent: string, entries: readonly DocumentEntry[], awaited: Set<string>): 'same' | 'waiting' | null {
    if (parent === DOCUMENT_ROOTS || statement(this.db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true }).get(parent) !== undefined) return null
    // An empty list of a block gone has nothing to place (EA13c: a new computer reads every list).
    if (entries.length === 0) return 'same'
    if ((dateOfId(parent)?.d ?? null) === null || !dateInPlace(this.db, parent)) {
      for (const e of entries) awaited.add(e.b)
      return 'waiting'
    }
    this.reader.begin()
    return null
  }

  /** The document's entries, each block once, but those whose block the index doesn't hold yet: they wait, in `awaited`. */
  private targetOf(entries: readonly DocumentEntry[], awaited: Set<string>): { target: DocumentEntry[]; waiting: boolean } {
    const exists = statement(this.db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
    const seen = new Set<string>()
    let waiting = false
    const target: DocumentEntry[] = []
    for (const e of entries) {
      if (seen.has(e.b)) continue
      seen.add(e.b)
      if (exists.get(e.b) === undefined) {
        waiting = true
        awaited.add(e.b)
        continue
      }
      target.push(e.r === 1 ? { b: e.b, r: 1 } : { b: e.b })
    }
    return { target, waiting }
  }

  /** The Calendar's, a year's or a month's: a year, month or day the document's list leaves out that something under it holds here stays. */
  private calendarStays(parent: string, visible: readonly DocumentEntry[], target: readonly DocumentEntry[], stays: Set<string>): void {
    const depth = parent === DAYS_BLOCK_ID ? 0 : this.reader.calendarDepth(parent)
    if (depth === null || depth >= 3) return
    const wanted = new Set(target.map((e) => e.b))
    for (const e of visible) if (!wanted.has(e.b) && this.reader.calendarDepth(e.b) === depth + 1) stays.add(e.b)
  }

  leave(row: PlaceRow): void {
    statement(this.db, 'DELETE FROM placements WHERE id = ?').run(row.id)
  }

  arrive(pid: string | null, e: DocumentEntry, position: string, had: PlaceRow | undefined, now: number): void {
    if (had !== undefined) {
      this.keep(had, position, e.r === 1 ? 1 : 0)
      return
    }
    statement(this.db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)').run(
      randomUUID(),
      e.b,
      pid,
      position,
      now,
      e.r === 1 ? 1 : 0,
    )
  }

  keep(row: PlaceRow, position: string, ref: number): void {
    if (row.position !== position || row.is_reference !== ref)
      statement(this.db, 'UPDATE placements SET position = ?, is_reference = ? WHERE id = ?').run(position, ref, row.id)
  }

  /** Every place of a list written again, in order, each keeping its id; the places the document's list leaves out after them. */
  whole({ pid, target, stays }: ListRead, byBlock: ReadonlyMap<string, PlaceRow>, now: number): void {
    const keep = new Set(target.map((e) => e.b))
    const visible = new Set(this.reader.list(pid ?? DOCUMENT_ROOTS).map((e) => e.b))
    for (const [b, row] of byBlock) if (visible.has(b) && !keep.has(b) && !stays.has(b)) this.leave(row)
    const left = [...byBlock].filter(([b]) => (!visible.has(b) || stays.has(b)) && !keep.has(b)).sort(([, x], [, y]) => (x.position < y.position ? -1 : 1))
    const keys = generateNKeysBetween(null, null, target.length + left.length)
    target.forEach((e, i) => {
      const had = byBlock.get(e.b)
      const ref = e.r === 1 ? 1 : 0
      const position = present(keys[i])
      if (had === undefined) this.arrive(pid, e, position, undefined, now)
      else statement(this.db, 'UPDATE placements SET position = ?, is_reference = ? WHERE id = ?').run(position, ref, had.id)
    })
    left.forEach(([, row], i) => statement(this.db, 'UPDATE placements SET position = ? WHERE id = ?').run(present(keys[target.length + i]), row.id))
  }

  after(parent: string): void {
    inDateOrder(this.db, this.reader, parent)
  }

  end(): void {
    // The workspace's places need nothing once every list is written.
  }
}
