// A read of the document into the index, landing in parts (M6,
// docs/plans/m6-phone-peer.md, step 6): a phone's first read of a workspace is
// every record the document holds, written into an index that holds none. In
// one transaction it would show no progress, and a stop would lose it all, so
// it lands a part at a time, each part one call of the applier and so one
// transaction, and says how far it is after each.
//
// The index ends as one call of the applier leaves it. The applier writes a
// call's names in an order of its own (`Applier.write`): every row, the
// fields' definitions, each row's tags and fields, the trash, the lists, each
// row's places, the other settings, and last what the whole settles. The
// parts keep that order across calls:
//
// 1. The records, `size` a part. A row is written from what it names: the
//    name of each node a label of its text follows, its tags' names, its
//    fields' definitions and the nodes its values hold. A part carries those
//    with it where they are still to be read, and what they name in turn, as
//    a part of a landing take carries a value's node (`applyPart`,
//    document.ts). A definition's settings row goes with its block.
// 2. The definitions' rows no block took with it, then the trash's.
// 3. The lists, whose blocks all stand by now.
// 4. The other settings rows.
// 5. The records a part left reading otherwise than the document, once more.
//    The index reads a row's tags, its places and its built line through the
//    lists and the settings, which came after it, so most of them read alike
//    now and are left alone. The rest are written with everything in place: a
//    block in several places takes its record's order here, and a built row
//    its line.
// 6. The blocks the index held with no record, which a read drops at its end.
// 7. What a whole read settles once: the fields' sources, and the rows the
//    trash holds.
// 8. The lists still waiting for a block, once more, as the next import reads
//    them.
//
// Three things follow the order of the writes, and a read in parts leaves
// them as they come: the ids a read draws at random (a place's, a typed
// field's, a value's line's, a year's made for a day); the Library's keys, and which of two pages made
// in the same minute it lists first; and, over an index that held rows, the
// logs the index's triggers keep, where a block's places written with its
// record and again after its lists show as a place taken away and made.
// Two rows that each show the other's name, which only a merge leaves, take
// their labels in the order their parts come.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { settleStoredSources } from '../services/tag-fields.js'
import { settleTrashHeld } from '../services/trash-held.js'
import { noNames, type Applied, type Applier, type DocumentNames, type DocumentSide } from './applier.js'
import type { ReadParts } from './document-options.js'
import { SETTINGS, type BlockRecord, type DocumentReader } from './reader.js'

/** What a read in parts works with: the index, the applier, both sides as the applier reads them, and the read's time. */
interface PartsRead {
  db: Database
  applier: Applier
  side: DocumentSide
  reader: DocumentReader
  now: number
  /** Called after each part, for what the document lets go of between two. */
  between: () => void
}

const DEFINITIONS = 'property_definitions'
const TRASH = 'trash'

/** A link with no label: its label follows its node, and the applier writes it from the node's name. */
const FOLLOWING = /\[\[id:([^\][]+)\]\]/gu

/** The blocks a record's rows are written from: one of them still to be read goes in the record's part. */
function named(rec: BlockRecord): string[] {
  const out: string[] = []
  const links = (text: unknown): void => {
    if (typeof text !== 'string') return
    for (const [, target] of text.matchAll(FOLLOWING)) if (target !== undefined) out.push(target)
  }
  links(rec.own['text'])
  links(rec.own['typed'])
  for (const key of ['templateTag', 'textBy']) {
    const tag = rec.own[key]
    if (typeof tag === 'string') out.push(tag)
  }
  for (const key of ['hidden', 'templateDeleted']) {
    const ids = rec.own[key]
    if (Array.isArray(ids)) out.push(...ids)
  }
  out.push(...rec.tags)
  for (const [field, { v }] of rec.fields) {
    if (!field.startsWith('key:')) out.push(field)
    for (const value of v) {
      if (typeof value === 'string') links(value)
      else out.push(value.ref)
    }
  }
  return out
}

class PartsReader {
  private readonly size: number
  /** How many names the read holds, and how many the index has taken. */
  private readonly of: number
  private done = 0
  /** What every part wrote, as one call would report it. */
  private readonly blocks = new Set<string>()
  private readonly unheld = new Set<string>()
  private lists = 0
  private settings = 0
  /** What the parts left to settle once they are all in (`Applied.sources`, `Applied.trashHeld`). */
  private readonly sources = new Set<string>()
  private trashHeld = false
  /** The definitions whose settings rows went with their blocks. */
  private readonly withBlock = new Set<string>()

  constructor(
    private readonly read: PartsRead,
    private readonly names: DocumentNames,
    private readonly parts: ReadParts,
  ) {
    this.size = Math.max(1, Math.floor(parts.size))
    let settings = 0
    for (const owners of names.settings.values()) settings += owners.size
    this.of = names.records.size + names.lists.size + settings
  }

  run(): Applied {
    const unkept = this.unkept()
    const short = this.records(unkept)
    this.settingsRows((table) => table === DEFINITIONS)
    this.settingsRows((table) => table === TRASH)
    const waiting = this.listParts()
    this.settingsRows((table) => table !== DEFINITIONS && table !== TRASH)
    this.again(short)
    if (unkept.length > 0) this.gone(unkept)
    this.settle()
    const last = this.onceMore(waiting)
    return {
      blocks: [...this.blocks],
      lists: this.lists,
      settings: this.settings,
      waiting: last?.waiting ?? [],
      awaited: last?.awaited ?? [],
      made: [],
      tagged: [],
      filled: [],
      placed: [],
      tables: [...this.names.settings.keys()],
      unheld: [...this.unheld],
    }
  }

  /** One part: one call of the applier, then the progress. What it left to settle waits for the end. */
  private apply(part: DocumentNames, took: number): Applied {
    const applied = this.read.applier.apply(part, this.read.now, true)
    for (const id of applied.blocks) this.blocks.add(id)
    for (const id of applied.sources ?? []) this.sources.add(id)
    if (applied.trashHeld === true) this.trashHeld = true
    this.lists += applied.lists
    this.settings += applied.settings
    this.step(took)
    return applied
  }

  private step(took: number): void {
    this.read.between()
    this.done += took
    this.parts.progress(this.done, this.of)
  }

  /**
   * The blocks the index holds as the read starts that the document keeps no
   * record of, in the names' order: one call of the applier finds them before
   * it writes anything, and drops them once everything is written.
   */
  private unkept(): string[] {
    const { db, side, reader } = this.read
    reader.begin()
    const held = statement(db, 'SELECT id FROM blocks', { pluck: true }).all() as string[]
    const found = new Set(held.filter((id) => this.names.records.has(id) && side.record(id) === null && reader.block(id) !== null))
    return found.size === 0 ? [] : [...this.names.records].filter((id) => found.has(id))
  }

  /**
   * The records, `size` a part, each part with what its records name that is
   * still to be read. Returns the records a part left reading otherwise than
   * the document, which are read once more at the end.
   */
  private records(unkept: readonly string[]): string[] {
    const left = new Set(this.names.records)
    for (const id of unkept) left.delete(id)
    const short: string[] = []
    while (left.size > 0) {
      const queue: string[] = []
      for (const id of left) {
        if (queue.length === this.size) break
        queue.push(id)
      }
      for (const id of queue) left.delete(id)
      const { part, took } = this.recordPart(queue, left)
      for (const id of this.apply(part, took).unheld) short.push(id)
    }
    return short
  }

  /**
   * A part of records from `queue`, its own first, in the names' order, then
   * what they name of `left`, as it is found, and what that names in turn.
   */
  private recordPart(queue: string[], left: Set<string>): { part: DocumentNames; took: number } {
    const definitions = this.names.settings.get(DEFINITIONS)
    const part = noNames()
    let took = 0
    // The queue grows as it is read: what a record names joins its end.
    for (const id of queue) {
      took++
      part.records.add(id)
      const rec = this.read.side.record(id)
      if (rec === null) continue
      if (definitions?.has(id) === true) {
        part.settings.set(DEFINITIONS, (part.settings.get(DEFINITIONS) ?? new Set<string>()).add(id))
        this.withBlock.add(id)
        took++
      }
      for (const dep of named(rec)) if (left.delete(dep)) queue.push(dep)
    }
    return { part, took }
  }

  /** The settings rows of the tables `which` takes, `size` owners a part, the tables in the applier's order. */
  private settingsRows(which: (table: string) => boolean): void {
    let part = noNames()
    let held = 0
    let took = 0
    for (const { table } of SETTINGS) {
      if (!which(table)) continue
      for (const owner of this.names.settings.get(table) ?? []) {
        part.settings.set(table, (part.settings.get(table) ?? new Set<string>()).add(owner))
        held++
        // A definition that went with its block is counted already; it is compared again here, and reads alike.
        if (!(table === DEFINITIONS && this.withBlock.has(owner))) took++
        if (held < this.size) continue
        this.keep(this.apply(part, took))
        part = noNames()
        held = 0
        took = 0
      }
    }
    if (held > 0) this.keep(this.apply(part, took))
  }

  /** The lists, `size` a part. Returns those left waiting for a block. */
  private listParts(): Set<string> {
    const waiting = new Set<string>()
    const lists = [...this.names.lists]
    for (let i = 0; i < lists.length; i += this.size) {
      const part = noNames()
      for (const parent of lists.slice(i, i + this.size)) part.lists.add(parent)
      const applied = this.keep(this.apply(part, part.lists.size))
      for (const parent of applied.waiting) waiting.add(parent)
    }
    return waiting
  }

  /** The records a part left reading otherwise, compared again now that the lists and the settings are in. */
  private again(short: readonly string[]): void {
    for (let i = 0; i < short.length; i += this.size) {
      const part = noNames()
      for (const id of short.slice(i, i + this.size)) part.records.add(id)
      this.keep(this.apply(part, 0))
    }
  }

  /** The blocks with no record, in one call, as one call of the applier drops them all at its end. */
  private gone(unkept: readonly string[]): void {
    const part = noNames()
    for (const id of unkept) part.records.add(id)
    this.keep(this.apply(part, part.records.size))
  }

  /** What a call that is not a first write of records says the index reads otherwise: the read's own answer. */
  private keep(applied: Applied): Applied {
    for (const id of applied.unheld) this.unheld.add(id)
    return applied
  }

  /** What one call settles at its end, over everything the parts wrote: the fields' sources, `size` blocks a transaction, and the rows the trash holds. */
  private settle(): void {
    const { db } = this.read
    const sources = [...this.sources]
    for (let i = 0; i < sources.length; i += this.size) {
      const some = sources.slice(i, i + this.size)
      db.transaction(() => {
        settleStoredSources(db, some)
      })()
      this.step(0)
    }
    if (!this.trashHeld) return
    db.transaction(() => {
      settleTrashHeld(db)
    })()
    this.step(0)
  }

  /** The lists left waiting for a block, read once more, as the next import reads them; null with none. */
  private onceMore(waiting: ReadonlySet<string>): Applied | null {
    if (waiting.size === 0) return null
    const part = noNames()
    for (const parent of waiting) part.lists.add(parent)
    const applied = this.keep(this.read.applier.apply(part, this.read.now))
    for (const id of applied.blocks) this.blocks.add(id)
    this.step(0)
    return applied
  }
}

/** `names` written into the index where it reads differently, in parts of `parts.size`, as one call of the applier would leave it. */
export function readInParts(read: PartsRead, names: DocumentNames, parts: ReadParts): Applied {
  return new PartsReader(read, names, parts).run()
}
