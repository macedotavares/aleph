// The window's copy of the shared node (the multiplayer spike,
// docs/plans/multiplayer-spike.md, D1 and step 5). The copy lives beside the
// row editors, so a remote change merges in the same place and the same
// moment as a keystroke, and a caret can be held across it.
//
// The window asks for the node once, at the first row an editor asks about.
// Where a node is shared, Loro is loaded then (the build with its WebAssembly
// inlined, so an ordinary start loads none of it), the document the main
// process holds is taken whole, and every change made here goes back to the
// main process as an update. Changes from elsewhere are merged as they
// arrive, unless something holds them: a composition, or a menu that
// remembers a place in a row.

import { sharedRowOfDelta, spliceOf, type SharedPill, type SharedRowText } from '@aleph/shared'
import type * as LoroBase64 from 'loro-crdt/base64'
import { sharedIpc, type SharedBridge } from '../lib/shared-ipc.js'

type Loro = typeof LoroBase64

/** How often queued changes look again at an open menu (D9). */
const MENU_RECHECK_MS = 50
const ROWS = 'rows'

/** One end of a remembered selection: a Loro cursor, or the offset itself where none can be kept (a caret at 0). */
interface AnchorEnd {
  cursor: LoroBase64.Cursor | undefined
  at: number
}

/** A selection remembered across a change from elsewhere (D7). */
export interface SharedAnchor {
  start: AnchorEnd
  end: AnchorEnd
}

/** What an editor bound to a shared row does around a change from elsewhere. */
export interface SharedBinder {
  /** Write what the editor holds and the copy doesn't have yet. */
  flush(): void
  /** Remember the selection, before the row's text changes. */
  beforeRemote(): void
  /** Draw the row again when `changed`, and put the selection back; let the remembered selection go either way. */
  afterRemote(changed: boolean): void
  /** True while changes from elsewhere must wait: a menu that remembers a place in the row is open. */
  holding(): boolean
}

/** A row of the shared node, as one editor sees it. */
export interface SharedRow {
  /** The row's text as the copy holds it. */
  read(): SharedRowText
  /** The editor's text, written as one splice and the pills' marks; `caret` (shared offset in `next`) settles where a repeated letter went. */
  write(next: SharedRowText, caret: number | null): void
  /** Remember the selection from `start` to `end` (shared offsets), by the characters beside it. */
  anchor(start: number, end: number): SharedAnchor
  /** Where a remembered selection stands now, as shared offsets; the anchor is let go. */
  resolve(anchor: SharedAnchor): [number, number]
  /** Hear changes from elsewhere, and from this window's other editors of the row; returns the way to stop. */
  bind(binder: SharedBinder): () => void
}

/** The window's copy of the shared node. */
export interface SharedReplica {
  /** A row of the copy; null until the copy is open, where no node is shared, and for a row it doesn't hold or let go of. */
  row(id: string): SharedRow | null
  /** Called once the copy opens; never where no node is shared. Returns the way to stop waiting. */
  whenOpen(callback: () => void): () => void
  /** Hold changes from elsewhere until the returned function is called. Holds count. */
  holdRemote(): () => void
  /** Stop sharing a row in this window (it gained formatting): its editors are unbound and the main process stops writing it. */
  release(id: string): void
  /** Whether `id` is a row this window shares now. */
  isShared(id: string): boolean
}

/** Loro, with its WebAssembly inlined: a chunk of its own, loaded only where a node is shared. */
const loadLoro = (): Promise<Loro> => import('loro-crdt/base64')

interface Binding {
  binder: SharedBinder
  /** The row handle it was bound through: a write through it is no news to it. */
  via: object
}

/** A copy of the shared node over `bridge`; `load` gives Loro. */
export function createSharedReplica(bridge: SharedBridge, load: () => Promise<Loro> = loadLoro): SharedReplica {
  return new Copy(bridge, load)
}

class Copy implements SharedReplica {
  state: 'idle' | 'opening' | 'open' | 'none' = 'idle'
  doc: LoroBase64.LoroDoc | null = null
  private ids = new Set<string>()
  private readonly texts = new Map<string, LoroBase64.LoroText>()
  private readonly released = new Set<string>()
  readonly bindings = new Map<string, Set<Binding>>()
  private readonly waiting = new Set<() => void>()
  private readonly queue: Uint8Array[] = []
  /** The rows the import under way changed, from Loro's events, which arrive as it runs. */
  private readonly changed = new Set<string>()
  private holds = 0
  private recheck: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly bridge: SharedBridge,
    private readonly load: () => Promise<Loro>,
  ) {}

  row(id: string): SharedRow | null {
    if (this.state === 'idle') void this.open()
    return this.textOf(id) === null ? null : new RowHandle(this, id)
  }

  whenOpen(callback: () => void): () => void {
    if (this.state === 'open' || this.state === 'none') return () => undefined
    if (this.state === 'idle') void this.open()
    this.waiting.add(callback)
    return () => {
      this.waiting.delete(callback)
    }
  }

  holdRemote(): () => void {
    this.holds++
    let done = false
    return () => {
      if (done) return
      done = true
      this.holds--
      this.drain()
    }
  }

  release(id: string): void {
    if (!this.ids.has(id) || this.released.has(id)) return
    this.released.add(id)
    this.bindings.delete(id)
    this.texts.get(id)?.free()
    this.texts.delete(id)
    this.bridge.release(id)
    this.drain()
  }

  isShared(id: string): boolean {
    return this.textOf(id) !== null
  }

  /** The row's Loro text, kept for the window's life; null for a row the copy doesn't share. */
  textOf(id: string): LoroBase64.LoroText | null {
    if (this.doc === null || !this.ids.has(id) || this.released.has(id)) return null
    const kept = this.texts.get(id)
    if (kept !== undefined) return kept
    const map = this.doc.getMap(ROWS)
    const text: unknown = map.get(id)
    map.free()
    if (text === undefined || text === null || typeof text !== 'object' || !('toDelta' in text)) return null
    this.texts.set(id, text as LoroBase64.LoroText)
    return text as LoroBase64.LoroText
  }

  /** Merge queued changes from elsewhere, unless something holds them. */
  drain(): void {
    if (this.state !== 'open' || this.holds > 0 || this.queue.length === 0) return
    if (this.allBound().some(({ binding }) => binding.binder.holding())) {
      this.recheck ??= setTimeout(() => {
        this.recheck = null
        this.drain()
      }, MENU_RECHECK_MS)
      return
    }
    this.applyRemote(this.queue.splice(0))
  }

  private allBound(): Array<{ id: string; binding: Binding }> {
    return [...this.bindings].flatMap(([id, set]) => [...set].map((binding) => ({ id, binding })))
  }

  private applyRemote(updates: Uint8Array[]): void {
    const doc = this.doc
    if (doc === null) return
    const bound = this.allBound()
    for (const { binding } of bound) binding.binder.flush()
    for (const { id, binding } of bound) if (!this.released.has(id)) binding.binder.beforeRemote()
    this.changed.clear()
    for (const update of updates) {
      try {
        doc.import(update)
      } catch (e) {
        console.error('[shared] an update could not be merged', e)
      }
    }
    for (const { id, binding } of bound) {
      if (this.bindings.get(id)?.has(binding) === true) binding.binder.afterRemote(this.changed.has(id))
    }
    this.changed.clear()
  }

  private async open(): Promise<void> {
    this.state = 'opening'
    // Heard before asking: the main process sends a window updates from its open on.
    const stop = this.bridge.onUpdate((update) => {
      this.queue.push(update)
      this.drain()
    })
    try {
      const answer = await this.bridge.open()
      if (answer === null) {
        this.close(stop)
        return
      }
      const loro = await this.load()
      this.doc = this.made(loro, answer.snapshot)
      this.ids = new Set(answer.rows)
      this.state = 'open'
      this.drain()
      const callbacks = [...this.waiting]
      this.waiting.clear()
      for (const callback of callbacks) callback()
    } catch (e) {
      console.error('[shared] the shared node could not be opened', e)
      this.close(stop)
    }
  }

  private close(stop: () => void): void {
    stop()
    this.state = 'none'
    this.waiting.clear()
  }

  private made(loro: Loro, snapshot: Uint8Array): LoroBase64.LoroDoc {
    const doc = new loro.LoroDoc()
    doc.configTextStyle({ pill: { expand: 'none' } })
    doc.import(snapshot)
    doc.subscribe((batch) => {
      if (batch.by !== 'import') return
      for (const event of batch.events) {
        const [top, id] = event.path
        if (top === ROWS && typeof id === 'string') this.changed.add(id)
      }
    })
    doc.subscribeLocalUpdates((update) => {
      this.bridge.send(update)
    })
    return doc
  }
}

/** A row of the copy, as the editor that asked for it sees it. */
class RowHandle implements SharedRow {
  constructor(
    private readonly copy: Copy,
    private readonly id: string,
  ) {}

  read(): SharedRowText {
    const text = this.copy.textOf(this.id)
    return text === null ? { text: '', pills: [] } : sharedRowOfDelta(text.toDelta())
  }

  write(next: SharedRowText, caret: number | null): void {
    const doc = this.copy.doc
    const text = this.copy.textOf(this.id)
    if (doc === null || text === null) return
    const before = sharedRowOfDelta(text.toDelta())
    const splice = spliceOf(before.text, next.text, caret)
    if (splice === null && samePills(before.pills, next.pills)) return
    // This window's other editors of the row hear the write as news.
    const others = [...(this.copy.bindings.get(this.id) ?? [])].filter((b) => b.via !== this)
    for (const b of others) b.binder.beforeRemote()
    if (splice !== null) text.splice(splice.at, splice.remove, splice.insert)
    const now = splice === null ? before : sharedRowOfDelta(text.toDelta())
    for (const pill of next.pills) {
      const has = now.pills.find((p) => p.at === pill.at)
      if (has?.id !== pill.id || has.label !== pill.label) text.mark({ start: pill.at, end: pill.at + 1 }, 'pill', { id: pill.id, label: pill.label })
    }
    doc.commit()
    for (const b of others) b.binder.afterRemote(true)
  }

  anchor(start: number, end: number): SharedAnchor {
    const text = this.copy.textOf(this.id)
    // The caret's rule: held by the character on its left, so text typed at it stays after it.
    const caret = (at: number): AnchorEnd => ({ cursor: at > 0 ? text?.getCursor(at - 1, 1) : undefined, at })
    if (start === end) return { start: caret(start), end: caret(end) }
    // A selection's start is held by its first character, so text typed at its start stays before it.
    return { start: { cursor: text?.getCursor(start, -1), at: start }, end: caret(end) }
  }

  resolve(anchor: SharedAnchor): [number, number] {
    const where = (end: AnchorEnd): number => {
      if (end.cursor === undefined) return end.at
      const pos = this.copy.doc?.getCursorPos(end.cursor)
      end.cursor.free()
      return pos === undefined ? end.at : pos.offset + (pos.side === 1 ? 1 : 0)
    }
    const start = where(anchor.start)
    const end = anchor.end === anchor.start ? start : where(anchor.end)
    return [start, Math.max(start, end)]
  }

  bind(binder: SharedBinder): () => void {
    const bindings = this.copy.bindings
    if (this.copy.textOf(this.id) === null) return () => undefined
    const binding: Binding = { binder, via: this }
    const set = bindings.get(this.id) ?? new Set<Binding>()
    set.add(binding)
    bindings.set(this.id, set)
    return () => {
      bindings.get(this.id)?.delete(binding)
      if (bindings.get(this.id)?.size === 0) bindings.delete(this.id)
      this.copy.drain()
    }
  }
}

/** Whether two rows' pills are the same mentions at the same places. */
function samePills(a: readonly SharedPill[], b: readonly SharedPill[]): boolean {
  return a.length === b.length && b.every((p) => a.some((q) => q.at === p.at && q.id === p.id && q.label === p.label))
}

let windowCopy: SharedReplica | null = null

/** This window's copy, over the preload bridge. Nothing is asked until a row is. */
export function windowReplica(): SharedReplica {
  windowCopy ??= createSharedReplica(sharedIpc)
  return windowCopy
}
