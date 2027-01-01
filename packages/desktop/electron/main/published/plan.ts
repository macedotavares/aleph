// Reading a node for publishing (docs/plans/n4-publish.md, 4.4): the walk
// from the node down its rows, then each block's body, made in units. Each
// unit takes its turn in the workspace's write line, works for at most
// `PUBLISH_UNIT_MS` and gives the turn back, so a node of 10,000 rows holds
// the main process 20 ms at a time. The turn goes back after the last unit
// too, so what the caller does next starts a unit of its own. The index can
// change between two units: a write that named one of the node's blocks, or a
// reload that built another index, starts the read again, up to three times.
// Writes nothing.

import { publishedBlock } from '@aleph/identity'
import { CONTAINER_KINDS, PUBLISH_UNIT_MS, type PublicKeyHex, type PublishedBlock, type PublishingResult } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { markOf, publishable } from '../services/published-mark.js'
import { inLine } from '../services/write-line.js'
import { apart } from './apart.js'
import { tagColorsByName } from '../services/tag-colors.js'
import { nodeName } from './node-name.js'
import { rowInput } from './row-input.js'
import { nextUnit } from './units.js'

/** How many times a read that changed under it is read again before the call gives up. */
const AGAIN = 3

/** What the call knows that the read needs. */
export interface NodeKnown {
  /** The key the node is published under. */
  author: PublicKeyHex
  /** Whether the instance holds `id` for this person, a receipt that isn't withheld: with the walk, the call's public set (4.4). */
  isPublished: (id: string) => boolean
  /** The call's time, in Unix milliseconds (D13). */
  publishedAt: number
  /**
   * Whether a write named one of the node's blocks since it was last asked.
   * `walked` says whether the read has reached a block so far, so a node never
   * published is known by its walk. It is asked at the start of every unit
   * after the first, and a yes starts the read again (the keeper's `watch`).
   */
  touched: (walked: (id: string) => boolean) => boolean
}

/** What a read answers. */
export interface NodeRead {
  /** Each block's body, the node's first, in the outline's order. */
  bodies: PublishedBlock[]
  /** The walk's ids, in the same order: the node's next `members`. */
  members: string[]
  /** The labels of the links and values that became text, in order, for the dialog. */
  mentions: string[]
  /** The labels of the links to files, which travel as text, in order, for the dialog. */
  files: string[]
  /** The names of the shared nodes under it that stay with their own people (`apart.ts`), each once, in order, for the dialog. */
  apart: string[]
  /**
   * The blocks of those shared nodes, down to any the person published by itself. None of them is sent. One the
   * instance still lists went public before its node was shared, so a release takes it down.
   */
  heldBack: string[]
}

/** The rows under a parent, before the shared ones are left out: none of a container kind, none in the Trash, in the list's order. */
const ROWS_UNDER = `SELECT p.block_id FROM placements p JOIN blocks b ON b.id = p.block_id
  WHERE p.parent_id = ? AND (b.kind IS NULL OR b.kind NOT IN (${CONTAINER_KINDS.map(() => '?').join(', ')}))
    AND NOT EXISTS (SELECT 1 FROM trash t WHERE t.block_id = p.block_id)
  ORDER BY p.position, p.rowid`

/** Every row under block `id`, each once, in the list's order, those of a shared node apart among them. */
const everyRowUnder = (db: Database, id: string): string[] => [...new Set(statement(db, ROWS_UNDER, { pluck: true }).all(id, ...CONTAINER_KINDS) as string[])]

/** The rows the walk takes under block `id`, each once, in the list's order: a body's `children`, whichever walk reaches it. */
export const rowsUnder = (db: Database, id: string): string[] => everyRowUnder(db, id).filter((row) => !apart(db, id, row))

/** One read of a node: the walk, then the bodies, a step at a time. */
class Reading {
  /** The blocks left to walk, the next last. */
  private readonly left: string[]
  /** Each walked block's rows, each once: a block is walked once, so a node placed under its own descendant ends the walk there. */
  private readonly rows = new Map<string, string[]>()
  private readonly members: string[] = []
  private readonly bodies: PublishedBlock[] = []
  private readonly mentions: string[] = []
  private readonly files: string[] = []
  /** The shared nodes left out, each with its name. */
  private readonly apart = new Map<string, string>()
  /** The blocks of the nodes left out still to walk, and those walked. */
  private readonly apartLeft: string[] = []
  private readonly heldBack = new Set<string>()
  /** The tags' colours, read once, before the first body. */
  private colors: ReadonlyMap<string, string> | null = null

  constructor(
    private readonly root: string,
    private readonly known: NodeKnown,
  ) {
    this.left = [root]
  }

  /** Steps until the read is done, true then, or until the unit's time is spent. */
  unit(ctx: Ctx): boolean {
    const until = performance.now() + PUBLISH_UNIT_MS
    for (;;) {
      if (this.step(ctx)) return true
      if (performance.now() >= until) return false
    }
  }

  answer(): NodeRead {
    return {
      bodies: this.bodies,
      members: this.members,
      mentions: this.mentions,
      files: this.files,
      apart: [...this.apart.values()],
      heldBack: [...this.heldBack].filter((id) => !this.rows.has(id)),
    }
  }

  /** One block walked, or once the walk is done, one body made. True when every body is made. */
  private step(ctx: Ctx): boolean {
    const next = this.left.pop()
    if (next !== undefined) {
      this.walk(ctx.db, next)
      return false
    }
    const kept = this.apartLeft.pop()
    if (kept !== undefined) {
      this.holdBack(ctx.db, kept)
      return false
    }
    const id = this.members[this.bodies.length]
    if (id === undefined) return true
    this.colors ??= tagColorsByName(ctx.db)
    const { input, labels, files } = rowInput(ctx, id, {
      author: this.known.author,
      isPublic: (target) => this.isPublic(ctx.db, target),
      children: this.rows.get(id) ?? [],
      colors: this.colors,
      publishedAt: this.known.publishedAt,
    })
    this.bodies.push(publishedBlock(input))
    this.mentions.push(...labels)
    this.files.push(...files)
    return this.bodies.length === this.members.length
  }

  /** Block `id` walked, in the outline's order: its rows kept, and those not yet walked left to walk, the first next. */
  private walk(db: Database, id: string): void {
    if (this.rows.has(id)) return
    const rows: string[] = []
    for (const row of everyRowUnder(db, id)) {
      if (!apart(db, id, row)) rows.push(row)
      else if (!this.apart.has(row)) {
        this.apart.set(row, nodeName(db, row, markOf(db, row)?.content ?? ''))
        this.apartLeft.push(row)
      }
    }
    this.rows.set(id, rows)
    this.members.push(id)
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i]
      if (row !== undefined && !this.rows.has(row)) this.left.push(row)
    }
  }

  /** Block `id` of a node left out: kept as one, and the rows under it left to walk. One the person published by itself is public in its own right, and ends the walk there. */
  private holdBack(db: Database, id: string): void {
    if (this.heldBack.has(id) || (markOf(db, id)?.domain ?? null) !== null) return
    this.heldBack.add(id)
    this.apartLeft.push(...everyRowUnder(db, id))
  }

  /** Whether the read has reached block `id`, to send it or to leave it out: the read's own blocks so far. */
  readonly walked = (id: string): boolean => this.rows.has(id) || this.heldBack.has(id)

  /** In the call's public set: one of the walk's blocks, which the walk has all of before the first body, or one the instance holds that no shared node keeps apart. */
  private isPublic(db: Database, id: string): boolean {
    return this.rows.has(id) || (this.known.isPublished(id) && !apart(db, this.root, id))
  }
}

/** What one unit came to. */
type UnitOutcome = 'more' | 'done' | 'again' | 'gone' | 'refused'

/** One read, unit by unit: its answer, or `again` when the index changed under it. */
async function readOnce(getCtx: () => Ctx | null, root: string, known: NodeKnown): Promise<PublishingResult<NodeRead> | 'again'> {
  const reading = new Reading(root, known)
  let db: Database | null = null
  for (;;) {
    const open = getCtx()
    if (open === null) return { ok: false, reason: 'no-workspace' }
    const outcome: UnitOutcome = await inLine(open, (): UnitOutcome => {
      // The index as it is at the unit's turn: a reload may have built another meanwhile.
      const ctx = getCtx()
      if (ctx === null) return 'gone'
      if (db === null) {
        if (!publishable(ctx.db, root)) return 'refused'
        db = ctx.db
      } else if (ctx.db !== db || known.touched(reading.walked)) return 'again'
      return reading.unit(ctx) ? 'done' : 'more'
    })
    if (outcome === 'done') {
      await nextUnit()
      return { ok: true, value: reading.answer() }
    }
    if (outcome === 'again') return 'again'
    if (outcome === 'gone') return { ok: false, reason: 'no-workspace' }
    if (outcome === 'refused') return { ok: false, reason: 'not-publishable' }
    await nextUnit()
  }
}

/**
 * Node `root` and every node under it, read for publishing (4.4): the walk
 * follows the placements down from the node, in each parent's order, over
 * blocks that are not in the Trash, leaves out a row of a container kind and
 * what is under it, and a shared node with an audience of its own
 * (`apart.ts`), and visits a block once. Each block's body is made by
 * `rowInput`, with the walk's blocks and the ones the instance holds as the
 * public set. Answers `not-publishable` for a node that can't be published,
 * `no-workspace` when the workspace closes, and `changed-while-reading` when
 * the index changed under the read four times in a row.
 */
export async function readNode(getCtx: () => Ctx | null, root: string, known: NodeKnown): Promise<PublishingResult<NodeRead>> {
  for (let read = 0; read <= AGAIN; read++) {
    const answer = await readOnce(getCtx, root, known)
    if (answer !== 'again') return answer
  }
  return { ok: false, reason: 'changed-while-reading' }
}
