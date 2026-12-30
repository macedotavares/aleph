// The formulas in sentences, their cells kept beside the keeper's formulas
// (FX5, docs/plans/fx5-formulas-in-a-sentence.md 2.12 to 2.15; the keeper is
// `formula-kept.ts`).
//
// A row's text can hold `{=…}`. Each one has a cell, made the first time a
// reader asks for it: a window's list (`facts`), a window's read of its key
// (`valuesOf`) or the phone's snapshot. Nothing scans the workspace at an
// open, and a cell is kept until its row's text drops its formula or the
// keeper is built again.
//
// - A cell's key is its row's id and a hash of its body (`inlineCellKey`), so
//   it stays the same when another formula is typed before it and when a
//   linked node is renamed. Two equal bodies in one row share a cell.
// - A cell is kept as a formula is (`KeptF`): the keeper evaluates it, holds
//   what it read in its reverse maps and marks it stale as it does a formula.
//   THIS is its row; a row with no place of its own, a value, reads from its
//   first live holder (`firstHolderOf`). Nothing reads a cell's value, and a
//   link to its row yields the row's text, so no cell stands in a cycle.
// - A formula whose result is a list keeps it in words, the text a sentence
//   shows (FX6, D26, `formula-list-results.ts`): the cell holds no item, and
//   counts as changed when its words do.
// - `take` hears the rows a change set names that have cells or keys waiting:
//   their texts are read again in one statement, a cell whose formula the text
//   no longer holds is let go, and a key a window asked for before its text
//   landed gets its cell and goes out with the change set.

import type { Database } from 'better-sqlite3'
import {
  CODE_KIND,
  FILE_FORMULA_OPTIONS,
  FORMULA_KIND,
  inlineCellKey,
  formulaShown,
  inlineFormulaSpans,
  inlineFormulaText,
  inlineKeyParts,
  parseFormula,
  withoutEscapes,
  type FormulaOptions,
  type FormulaResult,
  type FormulaValue,
  type KeptFormula,
  type ParsedFormula,
  type SnapshotInline,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import type { Cell } from './formula-cells.js'
import type { KeeperReads } from './formula-evaluating.js'
import { firstHolderOf, type KeptF, type Reads } from './formula-fields.js'
import type { Readers } from './formula-readers.js'
import { snapshotFormula } from './formula-snapshot-reads.js'
import { readCells } from './formula-world.js'

const NONE: readonly string[] = []
const NO_SET: ReadonlySet<string> = new Set()
const PENDING: KeptFormula = { pending: true }

/** A row as a read brings it: its text, and whether it has a place of its own where the read knows. */
export interface InlineRow {
  readonly id: string
  readonly content: string
  readonly placed?: boolean
}

const isIds = (read: readonly string[] | Reads): read is readonly string[] => Array.isArray(read)

/**
 * The cell of one formula in a sentence (2.12), in 600 bytes or less with
 * its share of the keeper's maps (2.14). Most read a linked value or two and
 * nothing else: those keep the ids alone, since the sets an evaluation
 * records are several hundred bytes a cell. Its parse, some 500 bytes, is
 * held only from the read that asks for its links to the end of its
 * evaluation, and made again, in 2 µs, by the next.
 */
class InlineCell implements KeptF {
  value: FormulaValue | null = null
  stale = true
  private tree: ParsedFormula | null = null
  /** What it read: the values' ids when that is all, one id as itself; else everything. */
  private read: string | readonly string[] | Reads | null = null

  constructor(
    readonly id: string,
    public content: string,
    /** THIS: its row, or a value's first live holder. */
    public self: string,
  ) {}

  get parsed(): ParsedFormula | null {
    return (this.tree ??= parseFormula(this.content, FILE_FORMULA_OPTIONS))
  }

  /** The body written again with the same key (a linked node's new name): its text follows, its value stands. */
  rewrite(content: string): void {
    this.content = content
    this.tree = null
  }

  get reads(): Reads | null {
    const read = this.read
    if (read === null) return null
    if (typeof read === 'string') return { values: [read], lists: NONE, whole: NO_SET, clock: false, holders: NONE, defs: NONE }
    return isIds(read) ? { values: read, lists: NONE, whole: NO_SET, clock: false, holders: NONE, defs: NONE } : read
  }

  /** What an evaluation read, which ends it: the parse is let go. */
  set reads(r: Reads | null) {
    this.tree = null
    this.read = null
    if (r === null) return
    const values = [...r.values]
    const lists = [...r.lists]
    const holders = [...r.holders]
    const defs = [...r.defs]
    // A read of the tree above counts as something else: the cell keeps it, or forgets what moves it (#1576).
    if (r.clock || r.whole.size > 0 || lists.length + holders.length + defs.length > 0 || r.ancestry !== undefined) {
      const tree =
        r.ancestry === undefined ? {} : { ancestry: { placed: [...r.ancestry.placed], tagged: [...r.ancestry.tagged], lineage: [...r.ancestry.lineage] } }
      this.read = { values, lists, whole: r.whole.size === 0 ? NO_SET : r.whole, clock: r.clock, holders, defs, ...tree }
    } else this.read = values.length === 1 ? (values[0] ?? NONE) : values
  }
}

/** What the cells ask of the keeper: its evaluation, the cells it holds of the nodes read by link with who reads them, and whether it is open. */
export interface InlineHost {
  readonly keeper: Pick<KeeperReads, 'resultFor' | 'keptCell' | 'decimalMark'>
  readonly direct: Map<string, Cell | null>
  readonly byValue: Pick<Readers, 'has'>
  /** False between a rebuild and its open: every value is pending then, and no cell is made. */
  opened(): boolean
  /** Whether a cell waits for a pause: a window gets the value it keeps (#1713). */
  waits(key: string): boolean
}

/** The bodies of the formulas a text holds, in order, without Org's escapes (2.6): parsed and keyed only so. */
export function bodiesOf(content: string): string[] {
  return inlineFormulaSpans(content).map(([start, end]) => withoutEscapes(content.slice(start + 2, end - 1)))
}

/** Whether a cell holds `body`: its text is `=` and the body. */
const holds = (cell: InlineCell, body: string): boolean => cell.content.length === body.length + 1 && cell.content.endsWith(body)

/**
 * A cell's text, `=` and its body, as a string of its own: a body sliced from
 * a row's text points at the whole text, and would keep it for as long as the
 * cell lives. A join writes its characters out.
 */
const textOf = (body: string): string => ['=', body].join('')

/**
 * A value as a run of the snapshot holds it (2.17): as a row shows it at
 * rest, or an error's token and words. The words name what the formula's
 * text names, so an error alone has its formula read again.
 */
function atRest(body: string, value: FormulaResult, options: FormulaOptions): SnapshotInline['formula'] {
  if (value.kind !== 'error') return { value: formulaShown(value, options).text }
  const { error } = snapshotFormula(textOf(body), value, options)
  return error === undefined ? {} : { error }
}

/** A row's cells: one as itself, an array from the second. Most rows hold one formula, and an array for it is 56 bytes. */
type RowCells = InlineCell | readonly InlineCell[]

const listed = (cells: RowCells | undefined): readonly InlineCell[] => (cells === undefined ? [] : cells instanceof InlineCell ? [cells] : cells)

/** Cells as a row keeps them, an array in one of its own length: one grown by a push holds room for 16 more. */
const packed = (cells: readonly InlineCell[]): RowCells => (cells.length === 1 ? (cells[0] ?? cells) : cells.slice())

const IN = 'IN (SELECT value FROM json_each(?))'
const ROWS = `SELECT b.id, b.content, b.kind, EXISTS (SELECT 1 FROM placements WHERE block_id = b.id) FROM blocks b WHERE b.id ${IN}`
const PLACED = `SELECT DISTINCT block_id FROM placements WHERE block_id ${IN}`

/** The named rows as the index holds them now, in one statement: a formula row and a code block read as holding no formula (2.7), a row gone left out. */
function readRows(db: Database, ids: readonly string[]): InlineRow[] {
  const rows = statement(db, ROWS, { raw: true }).all(JSON.stringify(ids)) as Array<[string, string, string | null, number]>
  return rows.map(([id, content, kind, placed]) => ({ id, content: kind === FORMULA_KIND || kind === CODE_KIND ? '' : content, placed: placed === 1 }))
}

/** The cells of the formulas in sentences, by row. */
export class KeptInline {
  /** Each row's cells: a row holds one formula or a few, searched by key. */
  private readonly byBlock = new Map<string, RowCells>()
  /** The keys a window asked for that their rows' texts did not hold yet (2.15), by row. */
  private readonly waiting = new Map<string, Set<string>>()
  private cells = 0

  constructor(private readonly host: InlineHost) {}

  /** A cell kept, by its key. */
  cell(key: string): KeptF | undefined {
    if (this.cells === 0) return undefined
    const parts = inlineKeyParts(key)
    return parts === null ? undefined : listed(this.byBlock.get(parts.block)).find((c) => c.id === key)
  }

  /** Whether a change set needs nothing of these: no cell, no key waiting. */
  idle(): boolean {
    return this.cells === 0 && this.waiting.size === 0
  }

  /** How many cells are kept. */
  size(): number {
    return this.cells
  }

  reset(): void {
    this.byBlock.clear()
    this.waiting.clear()
    this.cells = 0
  }

  /**
   * Each row's cells for the formulas its text holds now, in the text's
   * order, made where none is kept. THIS for the rows new to it: the row
   * where it has a place, which one statement says of them all; else its
   * first live holder.
   */
  private ensure(db: Database, rows: readonly InlineRow[]): Array<[InlineRow, InlineCell[]]> {
    const out: Array<[InlineRow, InlineCell[]]> = []
    const fresh: Array<[InlineRow, InlineCell[]]> = []
    for (const row of rows) {
      const bodies = bodiesOf(row.content)
      if (bodies.length === 0) continue
      const isNew = !this.byBlock.has(row.id)
      const now = this.cellsOf(row.id, bodies)
      if (isNew) fresh.push([row, now])
      out.push([row, now])
    }
    this.placeFresh(db, fresh)
    return out
  }

  /** A row's cells for `bodies`, in their order, each once: one is made, and kept with the row's others, where none holds a body. */
  private cellsOf(block: string, bodies: readonly string[]): InlineCell[] {
    const all = [...listed(this.byBlock.get(block))]
    const had = all.length
    const now: InlineCell[] = []
    for (const body of bodies) {
      const cell = this.cellFor(block, all, body)
      if (!now.includes(cell)) now.push(cell)
    }
    if (all.length === had) return now
    // THIS as the row's other cells hold it: a row new to it has its own read after.
    for (const cell of all.slice(had)) cell.self = all[0]?.self ?? block
    this.byBlock.set(block, packed(all))
    this.cells += all.length - had
    return now
  }

  /** The cell of `body` among a row's, made and added when none holds it. */
  private cellFor(block: string, cells: InlineCell[], body: string): InlineCell {
    const same = cells.find((c) => holds(c, body))
    if (same !== undefined) return same
    const key = inlineCellKey(block, body)
    const keyed = cells.find((c) => c.id === key)
    if (keyed !== undefined) {
      keyed.rewrite(textOf(body))
      return keyed
    }
    const cell = new InlineCell(key, textOf(body), block)
    cells.push(cell)
    return cell
  }

  /** THIS read for the rows new to it. */
  private placeFresh(db: Database, fresh: ReadonlyArray<[InlineRow, InlineCell[]]>): void {
    const unknown = fresh.filter(([row]) => row.placed === undefined).map(([row]) => row.id)
    const placed = new Set(unknown.length === 0 ? [] : (statement(db, PLACED, { pluck: true }).all(JSON.stringify(unknown)) as string[]))
    for (const [row, cells] of fresh) this.readSelf(db, row.id, row.placed ?? placed.has(row.id), cells)
  }

  /**
   * What a change set changed of the rows it names (2.12, 2.15), in one
   * statement for those that have cells or keys waiting, and none without:
   * a cell whose formula the text no longer holds is let go, as is every
   * cell of a row gone; a key waiting that the text now holds gets its cell,
   * marked; a row placed elsewhere reads THIS again, its cells marked. The
   * cells let go, whose reads the keeper takes away.
   */
  take(db: Database, named: readonly string[], places: ReadonlySet<string>, mark: (id: string) => boolean): KeptF[] {
    const gone: KeptF[] = []
    if (this.idle()) return gone
    const held = named.filter((id) => this.byBlock.has(id) || this.waiting.has(id))
    if (held.length === 0) return gone
    const now = new Map(readRows(db, held).map((row) => [row.id, row]))
    for (const id of held) {
      const row = now.get(id)
      const { cells, made } = this.cellsNow(id, row, gone)
      const moved = places.has(id)
      // THIS read again for a row placed elsewhere, and read for a row whose first cells these are.
      if (moved || made.length === cells.length) this.readSelf(db, id, row?.placed === true, cells)
      for (const cell of moved ? cells : made) mark(cell.id)
    }
    return gone
  }

  /** THIS for a row's cells: the row where it has a place, else its first live holder. */
  private readSelf(db: Database, id: string, placed: boolean, cells: readonly InlineCell[]): void {
    if (cells.length === 0) return
    const self = placed ? id : firstHolderOf(db, id).self
    for (const cell of cells) cell.self = self
  }

  /**
   * A row's cells as its text stands now (`row`, undefined for a row gone):
   * those whose formulas it still holds, then one made for each key waiting
   * that it holds now. The others go to `gone`, and no key waits any more.
   */
  private cellsNow(id: string, row: InlineRow | undefined, gone: KeptF[]): { cells: InlineCell[]; made: InlineCell[] } {
    const keys = new Map((row === undefined ? [] : bodiesOf(row.content)).map((body) => [inlineCellKey(id, body), body]))
    const was = listed(this.byBlock.get(id))
    const stay = was.filter((c) => keys.has(c.id))
    for (const c of was) if (!keys.has(c.id)) gone.push(c)
    const made: InlineCell[] = []
    for (const key of this.waiting.get(id) ?? []) {
      const body = keys.get(key)
      if (body !== undefined && !stay.some((c) => c.id === key)) made.push(new InlineCell(key, textOf(body), stay[0]?.self ?? id))
    }
    this.waiting.delete(id)
    const cells = stay.concat(made)
    this.cells += cells.length - was.length
    if (cells.length === 0) this.byBlock.delete(id)
    else this.byBlock.set(id, packed(cells))
    return { cells, made }
  }

  /**
   * The values of the formulas in rows' texts, by row and key (2.15): what
   * a list's read gives each such row. Cells are made for the formulas new
   * to it, and the cells of the nodes they link are read in one statement.
   * None before an open.
   */
  facts(ctx: Ctx, rows: readonly InlineRow[]): Map<string, Record<string, KeptFormula>> {
    const out = new Map<string, Record<string, KeptFormula>>()
    if (!this.host.opened()) return out
    const now = this.ensure(ctx.db, rows)
    this.holding(
      ctx,
      now.flatMap(([, cells]) => cells.filter((c) => !this.host.waits(c.id))),
      () => {
        for (const [row, cells] of now) out.set(row.id, Object.fromEntries(cells.map((c) => [c.id, this.shown(ctx, c)])))
      },
    )
    return out
  }

  /**
   * The formulas in the named rows' texts as the snapshot carries them
   * (2.17), each row's in its text's order, `options` the workspace's marks:
   * one statement reads the texts, cells are made for the formulas new to
   * it, and one still being worked out comes with neither value nor error.
   * None before an open.
   */
  snapshotOf(ctx: Ctx, ids: readonly string[], options: FormulaOptions): Map<string, SnapshotInline[]> {
    const out = new Map<string, SnapshotInline[]>()
    if (!this.host.opened() || ids.length === 0) return out
    const now = this.ensure(ctx.db, readRows(ctx.db, ids))
    const shown = (row: string, cells: readonly InlineCell[], body: string): SnapshotInline => {
      // Two bodies that differ by a label alone share a cell, which holds the text of one: that one is found by its key.
      const cell = cells.find((c) => holds(c, body)) ?? this.cell(inlineCellKey(row, body))
      const kept = cell === undefined ? PENDING : this.valueOf(ctx, cell)
      return { s: inlineFormulaText(body), formula: 'value' in kept ? atRest(body, kept.value, options) : {} }
    }
    this.holding(
      ctx,
      now.flatMap(([, cells]) => cells),
      () => {
        for (const [row, cells] of now)
          out.set(
            row.id,
            bodiesOf(row.content).map((body) => shown(row.id, cells, body)),
          )
      },
    )
    return out
  }

  /**
   * The value of each key among `ids` (2.15), and the ids that are no key,
   * `rest`. A key with no cell has its row's text read, with the other such
   * keys' rows in one statement, and its cell made; a key the text does not
   * hold yet (its save has not landed) is pending and waits for its row's
   * next change set. Every key is pending before an open.
   */
  valuesOf(ctx: Ctx, ids: readonly string[]): { out: Record<string, KeptFormula>; rest: string[] } {
    const out: Record<string, KeptFormula> = {}
    const rest: string[] = []
    const asked: Array<[string, string]> = []
    for (const id of ids) {
      const parts = inlineKeyParts(id)
      if (parts === null) rest.push(id)
      else asked.push([id, parts.block])
    }
    if (!this.host.opened()) for (const [key] of asked.splice(0)) out[key] = { pending: true }
    if (asked.length === 0) return { out, rest }
    const unread = new Set(asked.filter(([key]) => this.cell(key) === undefined).map(([, block]) => block))
    if (unread.size > 0) this.ensure(ctx.db, readRows(ctx.db, [...unread]))
    const cells: KeptF[] = []
    for (const [key, block] of asked) {
      const cell = this.cell(key)
      if (cell !== undefined) cells.push(cell)
      else {
        out[key] = { pending: true }
        this.wait(block, key)
      }
    }
    const worked = cells.filter((c) => !this.host.waits(c.id))
    this.holding(ctx, worked, () => {
      for (const cell of cells) out[cell.id] = this.shown(ctx, cell)
    })
    return { out, rest }
  }

  private wait(block: string, key: string): void {
    const waiting = this.waiting.get(block)
    if (waiting === undefined) this.waiting.set(block, new Set([key]))
    else waiting.add(key)
  }

  /** A cell's value as a window shows it: the one it keeps while it waits for a pause (#1713). */
  private shown(ctx: Ctx, cell: KeptF): KeptFormula {
    if (!this.host.waits(cell.id)) return this.valueOf(ctx, cell)
    return cell.value === null ? PENDING : { value: cell.value }
  }

  /** A cell's value, worked out first when it is stale. */
  private valueOf(ctx: Ctx, cell: KeptF): KeptFormula {
    const world = { pending: false }
    const value = this.host.keeper.resultFor(ctx, cell.id, world)
    return world.pending ? { pending: true } : { value }
  }

  /**
   * `work` run with the cells of the nodes the stale ones among `cells` link
   * read in one statement and held as the keeper holds a cell it read; those
   * no formula read are let go after.
   */
  private holding(ctx: Ctx, cells: readonly KeptF[], work: () => void): void {
    const { keeper, direct, byValue } = this.host
    const links = new Set<string>()
    for (const cell of cells) if (cell.stale) for (const link of cell.parsed?.links ?? []) if (keeper.keptCell(link) === undefined) links.add(link)
    const read = readCells(ctx.db, [...links], keeper.decimalMark())
    for (const link of links) direct.set(link, read.get(link)?.cell ?? null)
    try {
      work()
    } finally {
      for (const id of links) if (!byValue.has(id)) direct.delete(id)
    }
  }
}
