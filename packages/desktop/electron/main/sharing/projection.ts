// A shared node's text written from its document into the index
// (docs/plans/shared-node.md, D14, D42): the index, and through it the
// node's file, follow the document. A bound editor edits the document and
// never saves the row's text itself, so this write is how the words reach
// the files.
//
// 300 ms after the last change of any origin (a window's, another member's,
// a merged outside edit), each changed row whose index text differs from the
// document's is written as a typed edit is, with `updateBlock`, inside the
// write line's turn and as no window. The write runs with the guard lifted
// (`asSharing`) and with the pass mark set (`touched.ts`), so the triggers
// that watch for other paths' writes record none of it.
//
// At each row's write the document's point then and a hash of the text the
// index took are kept beside the document (`setWritten`). They are what D42
// reads: an edit made by another path is merged by forking the document at
// that point, and an index text whose hash differs from the one kept is an
// edit made while Aleph was closed.

import { createHash } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { PRIVATE_NODE_LABEL, type LabelOf } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { updateBlock } from '../services/block-edits.js'
import { blockLabel } from '../services/code-blocks.js'
import type { Ctx } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import type { Wait } from './relay-client.js'
import type { SharedDocument } from './shared-document.js'

/** How long after the last change the rows are written. */
export const PROJECTION_WAIT_MS = 300

const hashOf = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

/** Records that the index holds `texts` for these rows at the document's point now: what a build and a join leave for D42 to read. */
export function recordWritten(document: SharedDocument, texts: ReadonlyMap<string, string>): void {
  const at = document.point()
  document.transaction(() => {
    for (const [id, content] of texts) document.setWritten(id, hashOf(content), at)
  })
}

/** Keeps a document just built from `rows`, and records each row's text as the index holds it: what a build leaves, here or in the jobs process. */
export function keepBuilt(document: SharedDocument, rows: ReadonlyArray<{ id: string; content: string | null }>): void {
  document.save()
  const texts = new Map<string, string>()
  for (const row of rows) if (row.content !== null) texts.set(row.id, row.content)
  recordWritten(document, texts)
}

/** A block's label as this index reads it, for a mention's text: the words a member without the block reads in its place (D4). */
export function labelsOf(db: Database): LabelOf {
  const read = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?')
  return (id) => {
    const row = read.get(id) as { content: string; kind: string | null } | undefined
    return row === undefined ? PRIVATE_NODE_LABEL : blockLabel(row.content, row.kind)
  }
}

export interface ProjectionHost {
  /** The open workspace's context: the index it names may change at a reload. */
  ctx: () => Ctx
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

  constructor(private readonly host: ProjectionHost) {}

  /** Rows whose text the document changed: written 300 ms after the last of them. */
  mark(ids: Iterable<string>): void {
    let any = false
    for (const id of ids) {
      this.changed.add(id)
      any = true
    }
    if (any) this.soon()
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

  /** Whether rows wait for their write. */
  get waiting(): boolean {
    return this.changed.size > 0
  }

  /** Writes each changed row now, in the write line's turn. Resolves once they are written. */
  async flush(): Promise<void> {
    this.cancel?.()
    this.cancel = null
    if (this.changed.size === 0) return
    const { asNoWindow } = this.host
    const ctx = this.host.ctx()
    const write = (): number => asNoWindow(() => this.write())
    const wrote = ctx.line === undefined ? write() : await ctx.line.turn(write)
    if (wrote > 0) this.host.announce()
  }

  /** The pass itself: each changed row's text read from the document as it stands and written where the index differs. How many rows were written. */
  private write(): number {
    const { document, passing } = this.host
    const ctx = this.host.ctx()
    const ids = [...this.changed].sort()
    this.changed.clear()
    if (ids.length === 0) return 0
    const labelOf = labelsOf(ctx.db)
    const stored = statement(ctx.db, 'SELECT content, type FROM blocks WHERE id = ?')
    const shared = statement(ctx.db, 'SELECT 1 FROM shared_blocks WHERE block_id = ?')
    const at = document.point()
    let wrote = 0
    asSharing(ctx.db, () => {
      passing(() => {
        for (const id of ids) {
          const content = document.rowContent(id, labelOf)
          const row = stored.get(id) as { content: string; type: string | null } | undefined
          // A row this index doesn't hold as the node's (structure is SN2's) has nowhere to take the text.
          if (content === null || row === undefined || shared.get(id) === undefined) continue
          let now = row.content
          if (row.content !== content) {
            now = updateBlock(ctx, id, content, row.type, { labels: 'keep' }).content
            wrote++
          }
          document.setWritten(id, hashOf(now), at)
        }
      })
    })
    return wrote
  }

  /**
   * Merges into the document the rows another path wrote (D42): `ids`, the
   * rows the triggers recorded, or every row with text when `ids` is null, at
   * a start and after a reload, where a row counts as written by another path
   * when the index's text is not the one this projection last wrote. A row
   * the projection never wrote is written from the document. Runs in the
   * caller's turn of the write line.
   */
  reconcile(ids: readonly string[] | null): void {
    const { document } = this.host
    const stored = statement(this.host.ctx().db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
    const peers = new Set<string>()
    const before = document.version()
    for (const id of ids ?? document.rows()) {
      const content = stored.get(id) as string | undefined
      const written = document.written(id)
      if (content === undefined) continue
      if (written === null) {
        this.changed.add(id)
        continue
      }
      if (written.hash === hashOf(content)) {
        // The index holds what was written: the document may have moved on since, while Aleph was closed.
        if (ids === null) this.changed.add(id)
        continue
      }
      const peer = document.setTextFrom(id, content, written.at)
      if (peer !== null) peers.add(peer)
      // The merged text is the document's now: its write records the new point, and changes the index only where another member's words joined it.
      this.changed.add(id)
    }
    if (peers.size > 0) this.host.merged([...peers], document.updatesSince(before))
    if (this.changed.size > 0) this.soon()
  }

  /** The last pass, then no more. */
  async stop(): Promise<void> {
    await this.flush()
    this.stopped = true
  }
}
