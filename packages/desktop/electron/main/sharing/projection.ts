// A shared node's text written from its document into the index
// (docs/plans/shared-node.md, D14, D42): the index, and through it the
// node's file, follow the document. A bound editor edits the document and
// never saves the row's text itself, so this write is how the words reach
// the files.
//
// 300 ms after the last change of any origin (a window's, another member's,
// a merged outside edit), each changed row whose index text differs from the
// document's is written as a typed edit is, with `updateBlock`, in a turn of
// the write line and as no window. The write runs with the guard lifted
// (`asSharing`) and with the pass mark set (`touched.ts`), so the triggers
// that watch for other paths' writes record none of it. A pass writes for
// `PASS_MS` and leaves the rest for the next turn: a member's change of
// thousands of rows held the main process 0.9 ms a row in one turn.
//
// A row renamed relabels the person's own values and trails of it (#2281),
// and nothing of the row itself or of a shared node's rows' values and
// trails: those are the members' text. Its mentions follow in every row, a
// shared node's too: the document holds a mention as a pill, the node's id
// alone, labelled on each computer from its own index (`rowContent`), so the
// label is this computer's reading of the name and sends the room no edit
// (#2420). It does so once, when the row's text rests (#2421):
// a member typing a new name with pauses makes a pass at each, and a relabel
// at each would rewrite the person's rows with every partial name, and take a
// label of theirs that equals one as following the name. So a pass's write
// defers the labels (`ownLabelsWait`), from the text before the first, and
// `LABELS_REST_MS` after the row's last change they follow (`settleLabels`),
// as no window. A close settles what still waits (`stop`, and the session's
// `settleAllLabels`). Each of the person's computers relabels its own index.
// The wait is kept in the index with the row's text (`labels_waiting`,
// #2427), so a crash before the settle leaves it there: a start's check
// settles every wait of the node's rows that no rest of its run holds, once.
// The workspace's document keeps a label that follows its node as the link
// alone (`document/reader.ts`, which reads a waiting label as following too),
// so the relabel is no change between them.
//
// At each row's write the text the index took and a hash of it are kept
// beside the document (`setWritten`), once the index holds the pass. They are
// what D42 reads: an edit made by another path is merged from that text, in a
// copy of the row alone, with what the document changed since, and an index
// text whose hash differs from the one kept is an edit made while Aleph was
// closed.
//
// A pass that leaves no row waiting keeps the document's point too
// (`SETTLED`): up to there, the index was given every text the document
// holds. A start asks the document only for the rows whose text it changed
// since that point, which is none after a stop that wrote its last pass, and
// looks for what the index holds differently, a hash a row, in slices of
// `CHECK_MS`. Before, every start read every row's text from the document
// and recorded it again: 720 ms at 10,000 rows, the main process held
// throughout.

import { createHash } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { dateLabelOfId, PRIVATE_NODE_LABEL, type LabelOf } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { updateBlock } from '../services/block-edits.js'
import { blockLabel } from '../services/code-blocks.js'
import type { Ctx } from '../services/context.js'
import { deferredAsTheyStand, deferredLabelsFrom, ownLabelsWait, ownLabelsWaiting, settleLabels } from '../services/labels.js'
import { asSharing } from '../services/shared-guard.js'
import type { Wait } from './relay-client.js'
import type { DocumentPoint, SharedDocument } from './shared-document.js'

/** How long after the last change the rows are written. */
export const PROJECTION_WAIT_MS = 300

/**
 * How long a row's text rests, with no new change to it from the document,
 * before the person's own labels follow its name (#2421): the pause that ends
 * a step of the window's own typing (`TYPING_PAUSE_MS`, the History's).
 */
export const LABELS_REST_MS = 2000

/** How long a pass writes rows before the write line's other callers get their turn, ms. */
const PASS_MS = 20

/** How long a check of a node's rows runs before the event loop turns, ms, and the rows it reads from the index at a time. */
const CHECK_MS = 8
const CHECK_ROWS = 256

/** Where the document keeps its point at the last pass that left no row waiting. */
const SETTLED = 'settled'

/** The event loop's next task: where a check, a run of passes or a join's records let everything else in. */
export const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve)
  })

const hashOf = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

/**
 * Records that the index holds `texts` for these rows at the document's point
 * now: what a build and a join leave for D42 to read. With `settled`, they are
 * every row the index holds of the node, and the point is kept as a pass that
 * left none waiting keeps it.
 */
export function recordWritten(document: SharedDocument, texts: Iterable<readonly [string, string]>, settled = true): void {
  const at = document.point()
  document.transaction(() => {
    for (const [id, content] of texts) document.setWritten(id, hashOf(content), content)
    if (settled) document.setMeta(SETTLED, JSON.stringify(at))
  })
}

/** Keeps a document just built from `rows`, and records each row's text as the index holds it: what a build leaves, here or in the jobs process. */
export function keepBuilt(document: SharedDocument, rows: ReadonlyArray<{ id: string; content: string | null }>): void {
  document.save()
  const texts = new Map<string, string>()
  for (const row of rows) if (row.content !== null) texts.set(row.id, row.content)
  recordWritten(document, texts)
}

/** A block's label as this index reads it, for a mention's text: a date by its own words, and the words a member without the block reads in its place (D4). */
export function labelsOf(db: Database): LabelOf {
  const read = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?')
  return (id) => {
    const date = dateLabelOfId(id)
    if (date !== null) return date
    const row = read.get(id) as { content: string; kind: string | null } | undefined
    return row === undefined ? PRIVATE_NODE_LABEL : blockLabel(row.content, row.kind)
  }
}

/** How a mention reads in a row's text when the index held no block of its id as the row was written. */
const UNHELD_MENTION = `][${PRIVATE_NODE_LABEL}]]`

/**
 * The mentions of the node's own rows in the rows just `made`, labelled now that every row is in the index (#2459): a
 * join, and the take of an update that makes rows, write the rows in order, so a row linking to one under it was
 * written while that one wasn't there, and read "private node". The caller runs it with the guard lifted, in the
 * write that made the rows. Only a row whose text holds that label is read from the document again, and written where it reads
 * otherwise now, at the time its record says it was last edited, as it was made: a join whose rows link to nothing
 * inside the node pays a scan of each text, and a mention of a node the index doesn't hold reads as it did. `made`
 * takes each text the index holds now. A pause after each row written, as the rows' own steps give one.
 */
export function* labelInner(ctx: Ctx, document: SharedDocument, made: Map<string, string>): Generator<number, void, void> {
  const labelOf = labelsOf(ctx.db)
  for (const [id, text] of made) {
    if (!text.includes(UNHELD_MENTION)) continue
    const now = document.rowContent(id, labelOf)
    if (now === null || now === text) continue
    const updated = document.facts(id)?.updated ?? 0
    made.set(id, updateBlock(ctx, id, now, null, { labels: 'keep', ...(updated === 0 ? {} : { at: updated }) }).content)
    yield made.size
  }
}

export interface ProjectionHost {
  /** The open workspace's context: the index it names may change at a reload. */
  ctx: () => Ctx
  /** The shared node's block id. */
  node: string
  document: SharedDocument
  /** Runs `fn` with the pass mark set (`Touched.passing`), on the connection the index is open on now. */
  passing: <T>(fn: () => T) => T
  /** Runs `fn` as no window (`asWindow(NO_WINDOW, fn)`), handed in because this folder imports nothing of `ipc`. */
  asNoWindow: <T>(fn: () => T) => T
  /** Tells the windows the index changed. */
  announce: () => void
  /** Outside edits were merged into the document as `peers`' operations, which `update` holds: the service sends them and tells the windows. */
  merged: (peers: string[], update: Uint8Array) => void
  /** A pass that ran off the timer failed: the service notes it, and the rows wait for the next. */
  failed: () => void
  wait: Wait
}

export class Projection {
  /** The rows changed since the last pass. */
  private readonly changed = new Set<string>()
  private cancel: (() => void) | null = null
  private stopped = false
  /**
   * Whether this run still owes the node's rows a check against the index
   * (`reconcile(null)`), or let a row go at a write that failed: until then
   * no pass says the index was given every text.
   */
  private unchecked = true
  /** How many times a row was let go unwritten: a check that one happened during doesn't say the index holds every text. */
  private losses = 0
  /** The rows whose person's own labels wait for their text to rest, each with what cancels the wait that settles them. */
  private readonly resting = new Map<string, () => void>()

  constructor(private readonly host: ProjectionHost) {}

  /** Rows whose text the document changed: written 300 ms after the last of them. */
  mark(ids: Iterable<string>): void {
    let any = false
    for (const id of ids) {
      this.changed.add(id)
      any = true
      // A new change: the row's text hasn't rested yet.
      if (this.resting.has(id)) this.rest(id)
    }
    if (any) this.soon()
  }

  /**
   * The index holds every row as the document does, and each is recorded so
   * (`recordWritten`): a build's or a join's rows, made a moment ago. No check
   * is owed, and the rows that waited are let go.
   */
  trust(): void {
    this.changed.clear()
    this.unchecked = false
  }

  private soon(): void {
    if (this.stopped) return
    this.cancel?.()
    this.cancel = this.host.wait(PROJECTION_WAIT_MS, () => {
      this.cancel = null
      this.flush().catch(() => {
        this.host.failed()
      })
    })
  }

  /** The person's own labels of `id` follow its name once its text rests for `LABELS_REST_MS`, counted again from now. */
  private rest(id: string): void {
    if (this.stopped) return
    this.resting.get(id)?.()
    this.resting.set(
      id,
      this.host.wait(LABELS_REST_MS, () => {
        this.resting.delete(id)
        this.settle([id]).catch(() => {
          this.host.failed()
        })
      }),
    )
  }

  /**
   * The person's own labels of `ids` follow the names their texts hold now,
   * once, in a turn of the write line and as no window: no undo step of
   * theirs, as the pass's write makes none.
   */
  private async settle(ids: readonly string[]): Promise<void> {
    const ctx = this.host.ctx()
    const run = (): boolean => this.host.asNoWindow(() => ids.map((id) => settleLabels(ctx, id)).some((receipt) => receipt !== null))
    const changed = ctx.line === undefined ? run() : await ctx.line.turn(run)
    if (changed) this.host.announce()
  }

  /** Whether rows wait for their write. */
  get waiting(): boolean {
    return this.changed.size > 0
  }

  /** Writes the changed rows now, a pass a turn of the write line. Resolves once they are written. */
  async flush(): Promise<void> {
    this.cancel?.()
    this.cancel = null
    const { asNoWindow } = this.host
    let wrote = 0
    while (this.changed.size > 0) {
      const ctx = this.host.ctx()
      const write = (): number => asNoWindow(() => this.write())
      wrote += ctx.line === undefined ? write() : await ctx.line.turn(write)
      if (this.changed.size > 0) await nextTask()
    }
    if (wrote > 0) this.host.announce()
  }

  /**
   * One pass: for `PASS_MS`, each changed row's text read from the document
   * as it stands and written where the index differs, in one transaction of
   * the index; then what the index took recorded beside the document. A row
   * whose write is refused is let go and noted. How many rows were written.
   */
  private write(): number {
    const { document, passing } = this.host
    const ctx = this.host.ctx()
    const labelOf = labelsOf(ctx.db)
    const stored = statement(ctx.db, 'SELECT content, type, kind FROM blocks WHERE id = ?')
    const shared = statement(ctx.db, 'SELECT 1 FROM shared_blocks WHERE block_id = ?')
    const at = document.point()
    const began = performance.now()
    const took: Array<[id: string, text: string]> = []
    // The labels that waited, for a pass the index takes nothing of.
    const waitAgain = deferredAsTheyStand(ctx.db)
    let wrote = 0
    let refused = 0
    /** The document's text of a row written where the index differs: the text the index holds then, or null for a row with nowhere to take it. */
    const row = (id: string): string | null => {
      const content = document.rowContent(id, labelOf)
      const held = stored.get(id) as { content: string; type: string | null; kind: string | null } | undefined
      // A row this index doesn't hold as the node's (structure is SN2's) has nowhere to take the text.
      if (content === null || held === undefined || shared.get(id) === undefined) return null
      if (held.content === content) return content
      // The links to the row follow its new name once its text rests (#2421): mentions in every row (#2420), values and trails in the person's own (#2281).
      const now = ownLabelsWait(ctx.db, id, held.content, () =>
        ctx.db.transaction(() => updateBlock(ctx, id, content, held.type, { labels: 'keep' }).content)(),
      )
      wrote++
      return now
    }
    const pass = (): void => {
      for (const id of this.changed) {
        this.changed.delete(id)
        try {
          const now = row(id)
          if (now !== null) took.push([id, now])
        } catch {
          // why: one row's refused write is no reason to hold the others back; it is counted, and the next check finds it.
          refused++
        }
        if (performance.now() - began >= PASS_MS) break
      }
    }
    try {
      asSharing(ctx.db, () => {
        passing(() => {
          ctx.db.transaction(pass)()
        })
      })
    } catch (error) {
      // The index took nothing of this pass, and its rows were let go.
      waitAgain()
      this.lost()
      throw error
    }
    // Each row written, or whose labels still wait, rests from now.
    for (const [id] of took) if (deferredLabelsFrom(ctx.db, id) !== undefined) this.rest(id)
    if (refused > 0) this.lost()
    const settled = this.changed.size === 0 && !this.unchecked
    document.transaction(() => {
      for (const [id, now] of took) document.setWritten(id, hashOf(now), now)
      if (settled) document.setMeta(SETTLED, JSON.stringify(at))
    })
    if (refused > 0) this.host.failed()
    return wrote
  }

  /** A row was let go unwritten: no pass of this run says the index was given every text, and the next start checks each. */
  private lost(): void {
    this.losses++
    this.unchecked = true
    this.host.document.setMeta(SETTLED, null)
  }

  /**
   * The rows whose text the document changed since the last pass that left
   * no row waiting. Null when no point is kept, or the document doesn't hold
   * it: every row is then compared.
   */
  private moved(): Set<string> | null {
    const { document } = this.host
    const kept = document.meta(SETTLED)
    const ids = kept === null ? null : document.changedSince(JSON.parse(kept) as DocumentPoint)
    return ids === null ? null : new Set(ids)
  }

  /** The node's rows as the index holds them, each with its text, read `CHECK_ROWS` at a time in id order. */
  private *held(): Generator<Array<[id: string, content: string]>, void, void> {
    const page = statement(
      this.host.ctx().db,
      `SELECT s.block_id, b.content FROM shared_blocks s JOIN blocks b ON b.id = s.block_id
       WHERE s.node_id = ? AND s.block_id > ? ORDER BY s.block_id LIMIT ?`,
      { raw: true },
    )
    let after = ''
    for (;;) {
      const rows = page.all(this.host.node, after, CHECK_ROWS) as Array<[string, string]>
      if (rows.length === 0) return
      yield rows
      for (const [id] of rows) after = id
    }
  }

  /** The rows `ids` as the index holds them, `CHECK_ROWS` at a time. */
  private *named(ids: readonly string[]): Generator<Array<[id: string, content: string]>, void, void> {
    const stored = statement(this.host.ctx().db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
    for (let from = 0; from < ids.length; from += CHECK_ROWS) {
      const rows: Array<[string, string]> = []
      for (const id of ids.slice(from, from + CHECK_ROWS)) {
        const content = stored.get(id) as string | undefined
        if (content !== undefined) rows.push([id, content])
      }
      yield rows
    }
  }

  /**
   * Merges into the document the rows another path wrote (D42): `ids`, the
   * rows the triggers recorded, or every row the index holds of the node when
   * `ids` is null, at a start and after a reload, where a row counts as
   * written by another path when the index's text is not the one this
   * projection last wrote. A row the projection never wrote is written from
   * the document, and so is one whose text the document changed since its
   * last settled pass (`moved`). It runs in slices of `CHECK_MS`, the event loop turning between
   * them, on the node's own line: nothing reaches the document meanwhile.
   */
  async reconcile(ids: readonly string[] | null): Promise<void> {
    const whole = ids === null
    if (whole) this.unchecked = true
    // Up to its last settled pass the document gave the index every text: its side is read only for the rows it changed since.
    const moved = whole ? this.moved() : new Set<string>()
    const { losses } = this
    const { db } = this.host.ctx()
    const labelOf = labelsOf(db)
    // The rows whose labels' wait the run before left, in a crash (#2427).
    const owed: string[] = []
    let began = performance.now()
    for (const rows of whole ? this.held() : this.named(ids)) {
      this.page(rows, labelOf, moved)
      owed.push(...this.leftWaiting(db, rows))
      if (performance.now() - began < CHECK_MS) continue
      await nextTask()
      if (this.stopped) return
      began = performance.now()
    }
    if (owed.length > 0) await this.settle(owed)
    // A row let go unwritten while the check ran leaves it owed.
    if (whole && this.losses === losses) this.checked()
    if (this.changed.size > 0) this.soon()
  }

  /** Of `rows`, those whose labels wait for the projection with no rest of this run to settle them: a wait the run before left. */
  private leftWaiting(db: Database, rows: ReadonlyArray<[id: string, content: string]>): string[] {
    return rows.flatMap(([id]) => (!this.resting.has(id) && ownLabelsWaiting(db, id) ? [id] : []))
  }

  /**
   * Writes rows' texts for everyone in the node, as this person's own act (a
   * Restore, its undo): into the document, each merged with what changed since
   * its `base` where one is given, and then into the index, which holds them
   * once this resolves. It runs in slices on the node's own line, as a check does.
   */
  async rewrite(rows: ReadonlyArray<{ id: string; text: string; base: string | null }>): Promise<void> {
    const { document } = this.host
    const peers = new Set<string>()
    const before = document.version()
    let began = performance.now()
    for (const { id, text, base } of rows) {
      const peer = document.setTextFrom(id, text, base)
      if (peer !== null) {
        peers.add(peer)
        this.changed.add(id)
      }
      if (performance.now() - began < CHECK_MS) continue
      await nextTask()
      began = performance.now()
    }
    if (peers.size > 0) this.host.merged([...peers], document.updatesSince(before))
    await this.flush()
  }

  /** Some rows of a check, and what merging them gave the document handed on to be sent and shown. */
  private page(rows: ReadonlyArray<[id: string, content: string]>, labelOf: LabelOf, moved: ReadonlySet<string> | null): void {
    const { document } = this.host
    const peers = new Set<string>()
    const before = document.version()
    for (const [id, content] of rows) {
      const peer = this.check({ id, content }, labelOf, moved === null || moved.has(id))
      if (peer !== null) peers.add(peer)
    }
    if (peers.size > 0) this.host.merged([...peers], document.updatesSince(before))
  }

  /** The run's check of the node's rows ended: where nothing differs, the point is kept as a pass that left no row waiting keeps it. */
  private checked(): void {
    const { document } = this.host
    this.unchecked = false
    if (this.changed.size === 0) document.setMeta(SETTLED, JSON.stringify(document.point()))
  }

  /**
   * One row of a check, as the index holds it. The Loro peer that merged it
   * into the document when another path wrote it, or null. With `moved`, the
   * document may have changed the row's text since the index was given it: a
   * row the index holds as written is compared with the document's text too.
   */
  private check({ id, content }: { id: string; content: string }, labelOf: LabelOf, moved: boolean): string | null {
    const { document } = this.host
    const written = document.written(id)
    if (written === null) {
      if (document.has(id)) this.changed.add(id)
      return null
    }
    if (written.hash === hashOf(content)) {
      // The index holds what was written: the document may have moved on since, before a stop that wrote no pass.
      if (moved && document.rowContent(id, labelOf) !== content) this.changed.add(id)
      return null
    }
    // Its next pass records the row as the index holds it now.
    this.changed.add(id)
    // The index holds the document's own text, taken at a pass a stop cut before its record: nothing of another path's to merge.
    const now = document.rowContent(id, labelOf)
    if (now === content) return null
    // A row the document still holds as the index was given it has no member's words to keep apart from the edit: it is
    // written where the document stands. A row a member changed too is merged from the text last written, the row alone.
    const untouched = now !== null && hashOf(now) === written.hash
    // The merged text is the document's now: its write changes the index only where another member's words joined it.
    return document.setTextFrom(id, content, untouched ? null : written.text)
  }

  /** The last pass, and the labels that wait for a row's rest follow now; then no more. */
  async stop(): Promise<void> {
    await this.flush()
    const waiting = [...this.resting.keys()]
    for (const cancel of this.resting.values()) cancel()
    this.resting.clear()
    this.stopped = true
    if (waiting.length > 0) await this.settle(waiting)
  }
}
