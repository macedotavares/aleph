// The shared node (the multiplayer spike, docs/plans/multiplayer-spike.md,
// step 4): one node whose rows' text two copies of Aleph Server type in at
// once. The Server channel alone runs it, and only with both launch settings
// (D3): `ALEPH_SHARED_NODE`, the node's id, and `ALEPH_RELAY_URL`, the relay.
//
// The main process holds the node's document (`document/shared-document.ts`)
// and is the windows' one way to the relay. A window's update is taken into
// the document, sent to the other windows and to the relay; the relay's is
// taken and sent to every window. Half a second after the last update, of any
// origin, each row it changed is written into the index through the path a
// typed edit takes (D13), as no window's write, so every window reads it
// again; the Org file follows as it does for any edit. A row a window let go
// of (it gained formatting there) is never written.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fromSharedText, toSharedText, type SharedNodeOpen } from '@aleph/shared'
import { SERVER_NAME } from './channel.js'
import { openSharedDocument, type SharedDocument } from './document/shared-document.js'
import { subtreeIds } from './history/restore.js'
import { asWindow } from './ipc/graph-changed.js'
import { NO_WINDOW } from './phone-captures.js'
import { getBlock } from './services/block-reads.js'
import { updateBlock } from './services/block-edits.js'
import type { Ctx } from './services/context.js'
import { relayClient, type RelayClient, type RelayClientOptions } from './shared-relay-client.js'

/** After the last update, how long the index waits to be written: longer than a window's own save, 300 ms. */
const WRITE_MS = 500

/** The relay's room names, as it checks them. */
const ROOM_PART = /^[A-Za-z0-9-]{1,60}$/

interface SharedNodeSettings {
  nodeId: string
  relayUrl: string
}

/** The launch settings, read in the Server channel alone; null when either is missing. */
export function sharedNodeSettings(appName: string, env: NodeJS.ProcessEnv): SharedNodeSettings | null {
  if (appName !== SERVER_NAME) return null
  const nodeId = env['ALEPH_SHARED_NODE']?.trim() ?? ''
  const relayUrl = env['ALEPH_RELAY_URL']?.trim() ?? ''
  if (nodeId === '' || relayUrl === '') return null
  if (!ROOM_PART.test(nodeId)) {
    console.error(`[shared] ALEPH_SHARED_NODE is no node id: ${nodeId}`)
    return null
  }
  return { nodeId, relayUrl }
}

interface SharedNodeDeps extends SharedNodeSettings {
  /** The folder the documents are kept in, in app data. */
  dir: string
  getCtx: () => Ctx | null
  /** Sends an update to a window: false when the window is gone. */
  sendTo: (windowId: number, update: Uint8Array) => boolean
  /** The relay's client; the tests give their own. */
  connect?: (options: RelayClientOptions) => RelayClient
  writeMs?: number
}

/**
 * The node's rows the document shares: below it, with no kind (a formula
 * row's or a code block's text isn't a sentence), no tag building their text,
 * and text the shared form holds exactly.
 */
function sharedRows(ctx: Ctx, nodeId: string): Array<{ id: string; content: string }> {
  const rows: Array<{ id: string; content: string }> = []
  for (const id of [...subtreeIds(ctx.db, nodeId)].sort()) {
    if (id === nodeId) continue
    const block = getBlock(ctx, id)
    if (block.kind !== null || block.built !== undefined) continue
    const shared = toSharedText(block.content)
    if (shared === null || fromSharedText(shared) !== block.content) continue
    rows.push({ id, content: block.content })
  }
  return rows
}

/** Each row whose index text differs from the document's, written as a typed edit is, unless a window let go of it since: how many were. */
function writeRows(ctx: Ctx, texts: ReadonlyMap<string, string>, released: ReadonlySet<string>): number {
  let written = 0
  for (const [id, content] of texts) {
    if (released.has(id)) continue
    let stored: string
    try {
      stored = getBlock(ctx, id).content
    } catch {
      // why: a row deleted in this copy since; structure isn't shared, so its text has nowhere to go.
      continue
    }
    if (stored === content) continue
    updateBlock(ctx, id, content, null, { labels: 'keep' })
    written++
  }
  return written
}

export class SharedNode {
  private doc: SharedDocument | null = null
  private relay: RelayClient | null = null
  /** The windows that opened the node, by their web contents' id. */
  private readonly windows = new Set<number>()
  /** Rows an update changed, still to write into the index. */
  private readonly changed = new Set<string>()
  /** Rows a window let go of. */
  private readonly released = new Set<string>()
  private timer: NodeJS.Timeout | null = null
  private stopped = false

  constructor(private readonly deps: SharedNodeDeps) {}

  /** A window's open: the node's rows and the document to start from, or null when no workspace holds the node. */
  open(windowId: number): SharedNodeOpen | null {
    const doc = this.start()
    if (doc === null) return null
    this.windows.add(windowId)
    return { nodeId: this.deps.nodeId, rows: doc.rows(), snapshot: doc.snapshot() }
  }

  /** A window's update: taken, sent to the other windows and to the relay. */
  update(windowId: number, update: Uint8Array): void {
    if (this.doc === null) return
    this.take(update, windowId)
    this.relay?.send(update)
  }

  /** A row a window let go of: never written from the document again. */
  release(id: string): void {
    this.released.add(id)
    this.changed.delete(id)
  }

  /** Each changed row written into the index now. */
  flush(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    const doc = this.doc
    const ctx = this.deps.getCtx()
    if (doc === null || this.changed.size === 0) return
    if (ctx === null) {
      // A workspace opening again: the rows wait for it.
      this.soon()
      return
    }
    // The texts read now: a write that waits for the line runs after the document may have closed.
    const texts = new Map<string, string>()
    for (const id of this.changed) {
      const content = doc.rowContent(id)
      if (content !== null && !this.released.has(id)) texts.set(id, content)
    }
    this.changed.clear()
    const write = (): number => asWindow(NO_WINDOW, () => writeRows(ctx, texts, this.released))
    try {
      const done = ctx.line === undefined ? write() : ctx.line.turn(write)
      if (done instanceof Promise) {
        done.catch((err: unknown) => {
          console.error('[shared] the rows could not be written:', err)
        })
      }
    } catch (err) {
      console.error('[shared] the rows could not be written:', err)
    }
  }

  stop(): void {
    if (this.stopped) return
    this.flush()
    this.stopped = true
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.relay?.stop()
    this.relay = null
    this.doc?.close()
    this.doc = null
  }

  /** The document, opened at the first window's open, and the relay's client with it. */
  private start(): SharedDocument | null {
    if (this.doc !== null || this.stopped) return this.doc
    const ctx = this.deps.getCtx()
    if (ctx === null) return null
    let rows: Array<{ id: string; content: string }>
    try {
      getBlock(ctx, this.deps.nodeId)
      rows = sharedRows(ctx, this.deps.nodeId)
    } catch (err) {
      console.error(`[shared] the node ${this.deps.nodeId} could not be read:`, err)
      return null
    }
    mkdirSync(this.deps.dir, { recursive: true })
    const doc = openSharedDocument(join(this.deps.dir, `${this.deps.nodeId}.db`), this.deps.nodeId, rows)
    this.doc = doc
    this.relay = (this.deps.connect ?? relayClient)({
      url: this.deps.relayUrl,
      room: doc.room,
      after: doc.seq(),
      onUpdate: (update) => {
        this.take(update, null)
      },
      onSeq: (seq) => {
        this.doc?.setSeq(seq)
      },
      whole: () => doc.whole(),
    })
    // What this copy holds that the relay may not: typed while it was out of reach.
    this.relay.send(doc.whole())
    return doc
  }

  /** An update taken into the document and sent to every window but the one it came from. */
  private take(update: Uint8Array, from: number | null): void {
    const doc = this.doc
    if (doc === null) return
    let ids: string[]
    try {
      ids = doc.take(update)
    } catch (err) {
      console.error('[shared] an update could not be taken:', err)
      return
    }
    for (const id of this.windows) {
      if (id !== from && !this.deps.sendTo(id, update)) this.windows.delete(id)
    }
    for (const id of ids) if (!this.released.has(id)) this.changed.add(id)
    if (this.changed.size > 0) this.soon()
  }

  private soon(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.flush()
    }, this.deps.writeMs ?? WRITE_MS)
  }
}
