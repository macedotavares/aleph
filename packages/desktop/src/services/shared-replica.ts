// The window's copies of the shared nodes it shows (docs/plans/shared-node.md,
// D13 to D18). A copy lives beside the row editors, so another member's
// change merges in the same place and the same moment as a keystroke, and a
// caret can be held across it.
//
// Nothing is asked until an editor asks about a row. The window then reads
// which nodes this computer shares from its store, which the main process
// keeps current and which asks nothing (`shared-nodes.ts`; empty where
// nothing is shared, or sharing is off), and for a row that may be in one,
// asks which node holds it. Loro loads only when a row of a shared node is
// shown, and each node shown gets one copy: its document taken whole from the main process,
// every edit made here sent back as an update, and every update from
// elsewhere merged as it arrives. A composition or an open menu holds one
// row's drawing, never the copy (D16): its editor writes what it typed at
// the places it took when the hold began (`SharedRow.hold`).
//
// Each copy keeps an undo manager for this window's own operations (D17),
// whose steps the app's history records (`history/shared-text-step.ts`), and
// a presence store for the members' carets (D18).

import {
  fromSharedText,
  labelOf,
  markChanges,
  PRIVATE_NODE_LABEL,
  SHARED_BLOCKS,
  SHARED_CHANGE_SECONDS,
  SHARED_MEMBERS,
  SHARED_TEXT,
  SHARED_TEXT_STYLES,
  sharedRowOfDelta,
  spliceOf,
  type BlockKind,
  type MemberRole,
  type PublicKeyHex,
  type SharedNodePresence,
  type SharedRowText,
  type SharedSpan,
  type SignedProfile,
} from '@aleph/shared'
import type * as LoroBase64 from 'loro-crdt/base64'
import { sharedIpc, type SharedBridge } from '../lib/shared-ipc.js'
import { flattenOrgLabel } from '@aleph/org'
import { setSharedTextSteps, type SharedTextSteps } from './history/shared-text-step.js'
import { rawLocalDataService } from './local-data-service.js'
import { windowSharedNodes } from './shared-nodes.js'

type Loro = typeof LoroBase64

/** How long another member's caret stays after its last word, in milliseconds (D18). */
const PRESENCE_MS = 30_000
/** The least time between two presence updates this window sends, in milliseconds (D18). */
const PRESENCE_EVERY_MS = 50
/** How often a caret that stays put is said again, so it outlives `PRESENCE_MS` while its editor keeps it. */
const PRESENCE_KEEP_MS = 15_000
/** As many steps as the app's history keeps (`history-store.ts`). */
const UNDO_STEPS = 500

/** One end of a remembered selection: a Loro cursor, or the offset itself where none can be kept (a caret at 0). */
interface AnchorEnd {
  cursor: LoroBase64.Cursor | undefined
  at: number
}

/** A selection remembered across a change from elsewhere (D15). */
export interface SharedAnchor {
  start: AnchorEnd
  end: AnchorEnd
}

/** What an editor bound to a shared row does around a change it didn't make. */
export interface SharedBinder {
  /** Write what the editor holds and the copy doesn't have yet. */
  flush(): void
  /** Remember the selection, before the row's text changes. */
  beforeRemote(): void
  /** Draw the row again when `changed`, unless a hold keeps it; let the remembered selection go either way. */
  afterRemote(changed: boolean): void
  /** The copy is gone (the node isn't shared here any more): the editor lets go of the row. */
  released(): void
}

/** A composition or an open menu in one row (D16): what was typed meanwhile, landed at the places taken when it began. */
export interface SharedHold {
  /** Writes the editor's text `final` at the hold's places; `caret`, a shared offset in `final`, comes back as one in the copy, or null. */
  land(final: SharedRowText, caret: number | null): number | null
}

/** Another member's caret in a row, as shared offsets. */
export interface SharedCaret {
  person: PublicKeyHex
  device: PublicKeyHex
  start: number
  end: number
}

/** What a copy knows of a shared node's people (D18, D30). */
export interface SharedPeople {
  /** Each member's name, from the card the node's document holds for them, by person key. */
  names: ReadonlyMap<PublicKeyHex, string>
  /** The people with a caret in the node now, from another window or another computer. */
  here: ReadonlySet<PublicKeyHex>
}

/** A row of a shared node, as one editor sees it. */
export interface SharedRow {
  readonly node: string
  readonly kind: BlockKind | null
  /** The row's text as the copy holds it. */
  read(): SharedRowText
  /** The editor's text, written as one splice and the marks that differ; `caret` (a shared offset in `next`) settles where a repeated letter went. */
  write(next: SharedRowText, caret: number | null): void
  /** Remember the selection from `start` to `end` (shared offsets) by the characters beside it (D15). */
  anchor(start: number, end: number): SharedAnchor
  /** Where a remembered selection stands now; the anchor is let go. */
  resolve(anchor: SharedAnchor): [number, number]
  /** Holds the row's drawing from here (D16): the stretch from `start` to `end` of the text it reads now is where the editor types. */
  hold(start: number, end: number): SharedHold
  /** Hear changes from elsewhere, and from this window's other editors of the row; returns the way to stop. */
  bind(binder: SharedBinder): () => void
  /** This window's caret in the row, for the other members (D18). Sent at most every 50 ms. */
  setCaret(start: number, end: number): void
  /** This window has no caret in the node any more. */
  clearCaret(): void
  /** The other members' carets in the row. */
  carets(): SharedCaret[]
}

/** The window's copies of shared nodes. */
export interface SharedReplica {
  /** The row `id` of a shared node, from its copy; null where it isn't shared, while the window doesn't know yet, and for a row whose text the node doesn't share. */
  row(id: string): SharedRow | null
  /** Called each time `row(id)` may answer differently: a copy opened, the shared nodes changed. Returns the way to stop. */
  watch(callback: () => void): () => void
  /** A node's label for a mention, from the index: undefined while it is asked, null for a node this workspace doesn't hold (D4). */
  label(id: string): string | null | undefined
  /** What the copy of node `node` knows of its people; null while the window has no copy of it open. Asking opens one. */
  people(node: string): SharedPeople | null
  /** Called each time what a row's marks read may answer differently: `people`, a row's `carets` or a mention's `label` (a copy opened, a card written, a caret came, moved or went, a label learnt). Returns the way to stop. */
  watchMarks(callback: () => void): () => void
  /** Undoes this window's last step in node `node`; whether anything changed. */
  undo(node: string): boolean
  /** Redoes it. */
  redo(node: string): boolean
}

/** What a copy reaches outside: the main process, Loro, and the index's answers. */
export interface ReplicaDeps {
  bridge: SharedBridge
  /** Loro, with its WebAssembly inlined: a chunk of its own, loaded only where a shared row is shown. */
  load: () => Promise<Loro>
  /** The row's ancestors, root first, as the index places it. */
  ancestors: (id: string) => Promise<string[]>
  /** A node's label for a mention, from the index; null for one it doesn't hold. */
  label: (id: string) => Promise<string | null>
}

interface Binding {
  binder: SharedBinder
  /** The row handle it was bound through: a write through it is no news to it. */
  via: object
}

/** One shared node's copy in this window. */
class NodeCopy {
  state: 'opening' | 'open' | 'closed' = 'opening'
  doc: LoroBase64.LoroDoc | null = null
  role: MemberRole = 'edit'
  private loro: Loro | null = null
  private undoer: LoroBase64.UndoManager | null = null
  private presence: LoroBase64.EphemeralStore | null = null
  readonly texts = new Map<string, LoroBase64.LoroText>()
  private readonly kinds = new Map<string, BlockKind | null>()
  readonly bindings = new Map<string, Set<Binding>>()
  private readonly queue: Uint8Array[] = []
  /** The rows the change under way changed, from Loro's events, which arrive as it runs. */
  private readonly changed = new Set<string>()
  private readonly off: Array<() => void> = []
  /** Who said each presence key, from the presence the main process hands on. */
  private readonly who = new Map<string, { person: PublicKeyHex; device: PublicKeyHex }>()
  private sender: { person: PublicKeyHex; device: PublicKeyHex } | null = null
  private stepOpen = false
  private stepChanged = false
  private replaying = false
  private caretWanted: { row: string; start: number; end: number } | null = null
  private caretTimer: ReturnType<typeof setTimeout> | null = null
  private caretKeep: ReturnType<typeof setInterval> | null = null

  constructor(
    readonly node: string,
    private readonly deps: ReplicaDeps,
    private readonly opened: () => void,
    /** The copy's people or carets changed. */
    private readonly stirred: () => void = () => undefined,
  ) {}

  /** This window's presence key: its copy's Loro peer. */
  private get key(): string {
    return this.doc?.peerIdStr ?? ''
  }

  async open(): Promise<void> {
    const { bridge } = this.deps
    // Heard before asking: the main process sends a window updates from its open on.
    this.off.push(
      bridge.onUpdate((update) => {
        if (update.node !== this.node) return
        this.queue.push(update.update)
        this.drain()
      }),
      bridge.onPresence((presence) => {
        if (presence.node === this.node) this.takePresence(presence)
      }),
    )
    try {
      const answer = await bridge.open(this.node)
      if (answer === null || this.isClosed()) {
        if (answer !== null) bridge.close(this.node)
        this.close()
        return
      }
      const loro = await this.deps.load()
      if (this.isClosed()) {
        bridge.close(this.node)
        return
      }
      this.loro = loro
      this.role = answer.role
      this.doc = this.made(loro, answer.snapshot)
      this.state = 'open'
      this.drain()
      this.opened()
    } catch (e) {
      console.error('[shared] a shared node could not be opened', e)
      this.close()
    }
  }

  /** Whether the copy was closed: read again after each wait, as a close can come during one. */
  private isClosed(): boolean {
    return this.state === 'closed'
  }

  private made(loro: Loro, snapshot: Uint8Array): LoroBase64.LoroDoc {
    const doc = new loro.LoroDoc()
    doc.configTextStyle(SHARED_TEXT_STYLES)
    doc.setRecordTimestamp(true)
    doc.setChangeMergeInterval(SHARED_CHANGE_SECONDS)
    doc.import(snapshot)
    doc.subscribe((batch) => {
      for (const id of batch.events.map((event) => rowOfTextPath(event.path))) if (id !== null) this.changed.add(id)
      if (batch.events.some((event) => event.path[0] === SHARED_MEMBERS)) this.stirred()
    })
    doc.subscribeLocalUpdates((update) => {
      this.deps.bridge.send(this.node, update)
    })
    this.undoer = new loro.UndoManager(doc, {
      mergeInterval: 0,
      maxUndoSteps: UNDO_STEPS,
      onPush: (isUndo) => {
        if (isUndo && !this.replaying) this.stepChanged = true
        return { value: null, cursors: [] }
      },
    })
    const presence = new loro.EphemeralStore(PRESENCE_MS)
    presence.subscribeLocalUpdates((bytes) => {
      this.deps.bridge.presence(this.node, bytes)
    })
    presence.subscribe((event) => {
      const from = this.sender
      if (from !== null) for (const key of [...event.added, ...event.updated]) this.who.set(key, from)
      for (const key of event.removed) this.who.delete(key)
      this.stirred()
    })
    this.presence = presence
    return doc
  }

  close(): void {
    if (this.state === 'closed') return
    const wasOpen = this.state === 'open'
    this.state = 'closed'
    for (const stop of this.off.splice(0)) stop()
    for (const set of [...this.bindings.values()]) for (const b of [...set]) b.binder.released()
    this.bindings.clear()
    this.stopCaret()
    for (const text of this.texts.values()) text.free()
    this.texts.clear()
    this.undoer?.free()
    this.presence?.destroy()
    this.doc?.free()
    this.doc = null
    if (wasOpen) this.deps.bridge.close(this.node)
  }

  // --- the rows -------------------------------------------------------------------

  /** Whether the copy holds the row's text. */
  holds(id: string): boolean {
    return this.textOf(id) !== null
  }

  /** The row's Loro text, kept while the copy is; null for a row whose text the node doesn't share. */
  textOf(id: string): LoroBase64.LoroText | null {
    const kept = this.texts.get(id)
    if (kept !== undefined) return kept
    const doc = this.doc
    if (doc === null) return null
    const blocks = doc.getMap(SHARED_BLOCKS)
    const record: unknown = blocks.get(id)
    blocks.free()
    const loro = this.loro
    if (loro === null || !(record instanceof loro.LoroMap)) return null
    const text: unknown = record.get(SHARED_TEXT)
    const kind: unknown = record.get('kind')
    record.free()
    if (!(text instanceof loro.LoroText)) return null
    this.texts.set(id, text)
    this.kinds.set(id, typeof kind === 'string' ? (kind as BlockKind) : null)
    return text
  }

  kindOf(id: string): BlockKind | null {
    return this.kinds.get(id) ?? null
  }

  read(id: string): SharedRowText {
    const text = this.textOf(id)
    return text === null ? { text: '', spans: [] } : sharedRowOfDelta(text.toDelta())
  }

  cursorAt(id: string, at: number, side: -1 | 1): LoroBase64.Cursor | undefined {
    return this.textOf(id)?.getCursor(at, side)
  }

  positionOf(cursor: LoroBase64.Cursor): number | null {
    const pos = this.doc?.getCursorPos(cursor)
    return pos === undefined ? null : pos.offset + (pos.side === 1 ? 1 : 0)
  }

  /** A change this window makes: it joins the open step, which the history ends (D17). */
  beginStep(): void {
    if (this.stepOpen || this.replaying || this.undoer === null) return
    this.undoer.groupStart()
    this.stepOpen = true
  }

  commit(): void {
    this.doc?.commit()
  }

  /** The step open now ends: whether it changed anything. */
  endStep(): boolean {
    if (this.stepOpen) {
      try {
        this.undoer?.groupEnd()
      } catch {
        // why: a change from elsewhere in the same text ends Loro's group itself; there is nothing left to end.
      }
      this.stepOpen = false
    }
    const changed = this.stepChanged
    this.stepChanged = false
    return changed
  }

  /** This window's other editors of the row, which hear a write as news. */
  others(id: string, via: object): SharedBinder[] {
    return [...(this.bindings.get(id) ?? [])].filter((b) => b.via !== via).map((b) => b.binder)
  }

  // --- changes from elsewhere, and undo ---------------------------------------------

  private bound(): Array<{ id: string; binder: SharedBinder }> {
    return [...this.bindings].flatMap(([id, set]) => [...set].map((b) => ({ id, binder: b.binder })))
  }

  /** Runs `change` with every bound editor told before and after, as a change from elsewhere. */
  private around(change: () => void): void {
    const bound = this.bound()
    for (const { binder } of bound) binder.flush()
    for (const { binder } of bound) binder.beforeRemote()
    this.changed.clear()
    change()
    for (const { id, binder } of bound) if (this.bindings.get(id) !== undefined) binder.afterRemote(this.changed.has(id))
    this.changed.clear()
  }

  /** Merges the updates that arrived. */
  drain(): void {
    const doc = this.doc
    if (this.state !== 'open' || doc === null || this.queue.length === 0) return
    const updates = this.queue.splice(0)
    this.around(() => {
      for (const update of updates) {
        try {
          doc.import(update)
        } catch (e) {
          console.error('[shared] an update could not be merged', e)
        }
      }
    })
  }

  /**
   * Undoes or redoes this window's last step (D17): whether anything moved,
   * and the bound row it changed, as it read before and after.
   */
  step(dir: 'undo' | 'redo'): { moved: boolean; row: { id: string; was: SharedRowText; now: SharedRowText } | null } {
    const undoer = this.undoer
    if (undoer === null || this.state !== 'open') return { moved: false, row: null }
    this.endStep()
    const before = new Map([...this.bindings.keys()].map((id) => [id, this.read(id)]))
    let moved = false
    let changed: string[] = []
    this.around(() => {
      this.replaying = true
      try {
        moved = dir === 'undo' ? undoer.undo() : undoer.redo()
      } finally {
        this.replaying = false
      }
      changed = [...this.changed]
    })
    const id = changed.find((row) => before.has(row))
    const was = id === undefined ? undefined : before.get(id)
    return { moved, row: id === undefined || was === undefined ? null : { id, was, now: this.read(id) } }
  }

  /** The bound editors of rows whose text holds a mention of `id` draw it again, its label learned. */
  relabel(id: string): void {
    for (const [row, set] of [...this.bindings]) {
      if (!mentions(this.read(row), id)) continue
      for (const b of [...set]) {
        b.binder.beforeRemote()
        b.binder.afterRemote(true)
      }
    }
  }

  // --- presence -------------------------------------------------------------------

  private takePresence(presence: SharedNodePresence): void {
    const store = this.presence
    if (store === null) return
    this.sender = { person: presence.person, device: presence.device }
    try {
      store.apply(presence.bytes)
    } catch (e) {
      console.error('[shared] a caret could not be read', e)
    } finally {
      this.sender = null
    }
  }

  setCaret(row: string, start: number, end: number): void {
    this.caretWanted = { row, start, end }
    if (this.caretTimer !== null) return
    this.sendCaret()
    this.caretTimer = setTimeout(() => {
      this.caretTimer = null
      if (this.caretWanted !== null) this.sendCaret()
    }, PRESENCE_EVERY_MS)
    this.caretKeep ??= setInterval(() => {
      if (this.caretWanted !== null) this.sendCaret()
    }, PRESENCE_KEEP_MS)
  }

  private sendCaret(): void {
    const want = this.caretWanted
    const store = this.presence
    if (want === null || store === null) return
    // A caret is kept after the character on its left; a selection's start before the one on its right (D15).
    const head = this.cursorAt(want.row, Math.max(0, want.end - 1), 1)
    const anchor = want.start === want.end ? head : this.cursorAt(want.row, want.start, -1)
    const entry: Record<string, string | Uint8Array> = { row: want.row, anchor: anchor?.encode() ?? new Uint8Array(), head: head?.encode() ?? new Uint8Array() }
    store.set(this.key, entry)
    anchor?.free()
    if (head !== anchor) head?.free()
  }

  clearCaret(): void {
    this.caretWanted = null
    this.stopCaret()
    if (this.state === 'open') this.presence?.delete(this.key)
  }

  private stopCaret(): void {
    if (this.caretTimer !== null) clearTimeout(this.caretTimer)
    if (this.caretKeep !== null) clearInterval(this.caretKeep)
    this.caretTimer = null
    this.caretKeep = null
  }

  /** Each member's name from their card, and who has a caret in the node now. */
  people(): SharedPeople {
    const names = new Map<PublicKeyHex, string>()
    const here = new Set<PublicKeyHex>()
    const doc = this.doc
    if (doc !== null) {
      const map = doc.getMap(SHARED_MEMBERS)
      for (const [person, card] of Object.entries(map.toJSON() as Record<string, SignedProfile | undefined>)) names.set(person, card?.profile.name ?? '')
      map.free()
    }
    for (const key of Object.keys(this.presence?.getAllStates() ?? {})) {
      const who = this.who.get(key)
      if (key !== this.key && who !== undefined) here.add(who.person)
    }
    return { names, here }
  }

  /** The other members' carets in the row. */
  carets(row: string): SharedCaret[] {
    const store = this.presence
    const loro = this.loro
    if (store === null || loro === null) return []
    const out: SharedCaret[] = []
    for (const [key, value] of Object.entries(store.getAllStates())) {
      const who = this.who.get(key)
      const entry = value as { row?: unknown; anchor?: unknown; head?: unknown } | undefined
      if (key === this.key || who === undefined || entry?.row !== row) continue
      const [start, end] = [this.decoded(loro, entry.anchor), this.decoded(loro, entry.head)]
      out.push({ ...who, start: Math.min(start, end), end: Math.max(start, end) })
    }
    return out
  }

  private decoded(loro: Loro, bytes: unknown): number {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return 0
    const cursor = loro.Cursor.decode(bytes)
    try {
      return this.positionOf(cursor) ?? 0
    } finally {
      cursor.free()
    }
  }
}

/** The row whose text an event's path names, or null for any other change. */
function rowOfTextPath(path: readonly unknown[]): string | null {
  const [top, id, key] = path
  return top === SHARED_BLOCKS && key === SHARED_TEXT && typeof id === 'string' ? id : null
}

/** Takes the marks `changes.clear` off the text, then puts `changes.set` on. */
function restyle(text: LoroBase64.LoroText, changes: ReturnType<typeof markChanges>): void {
  changes.clear.forEach(({ start, end, key }) => {
    text.unmark({ start, end }, key)
  })
  changes.set.forEach(({ start, end, key, value }) => {
    text.mark({ start, end }, key, value)
  })
}

/** Whether two readings of a row are one text with the same spans. */
function sameRow(a: SharedRowText, b: SharedRowText): boolean {
  return a.text === b.text && JSON.stringify(a.spans) === JSON.stringify(b.spans)
}

/** Whether the row's text holds a mention of the node `id`. */
function mentions(row: SharedRowText, id: string): boolean {
  return row.spans.some((span) => span.kind === 'pill' && span.id === id)
}

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n))

/** A stretch's span cut to what lies from `start` up to `end` (`inside`), or to what lies out of it, moved by `shift`. */
function clippedRange(span: Exclude<SharedSpan, { at: number }>, start: number, end: number, inside: boolean, shift: number): SharedSpan[] {
  if (inside) {
    const [from, to] = [Math.max(span.start, start), Math.min(span.end, end)]
    return from < to ? [{ ...span, start: from + shift, end: to + shift }] : []
  }
  const out: SharedSpan[] = []
  if (span.start < start) out.push({ ...span, end: Math.min(span.end, start) })
  if (span.end > end) out.push({ ...span, start: Math.max(span.start, end) })
  return out
}

/** The spans of `spans` from `start` up to `end` (`inside`), or out of it, moved by `shift`. */
function clipped(spans: readonly SharedSpan[], start: number, end: number, inside: boolean, shift: number): SharedSpan[] {
  return spans.flatMap((span) => {
    if (!('at' in span)) return clippedRange(span, start, end, inside, shift)
    return (span.at >= start && span.at < end) === inside ? [{ ...span, at: span.at + shift }] : []
  })
}

/**
 * The row `now`, its `length` characters from `at` styled as the editor's
 * text `typed` styles its own from `typedAt`: what a hold lands is written
 * with the marks it was typed with, and every other character keeps its own.
 */
function landedSpans(now: SharedRowText, typed: SharedRowText, at: number, typedAt: number, length: number): SharedRowText {
  return { text: now.text, spans: [...clipped(now.spans, at, at + length, false, 0), ...clipped(typed.spans, typedAt, typedAt + length, true, at - typedAt)] }
}

/** Where a hold began: the text it read, the stretch the editor types in, and that stretch's ends by the characters beside them. */
interface HoldStart {
  base: SharedRowText
  start: number
  end: number
  from: SharedAnchor
  to: SharedAnchor | null
}

/** A row of a node's copy, as the editor that asked for it sees it. */
class RowHandle implements SharedRow {
  constructor(
    private readonly copy: NodeCopy,
    private readonly id: string,
  ) {}

  get node(): string {
    return this.copy.node
  }

  get kind(): BlockKind | null {
    return this.copy.kindOf(this.id)
  }

  read(): SharedRowText {
    return this.copy.read(this.id)
  }

  /** The row's Loro text, where this window may change it. */
  private text(): LoroBase64.LoroText | null {
    return this.copy.state === 'open' && this.copy.role === 'edit' ? this.copy.textOf(this.id) : null
  }

  /** Changes the row: `edit` makes its characters' change and answers the marks it should end with. This window's other editors of the row hear it as news. */
  private change(text: LoroBase64.LoroText, edit: () => SharedRowText): void {
    const others = this.copy.others(this.id, this)
    for (const binder of others) binder.beforeRemote()
    this.copy.beginStep()
    const target = edit()
    const now = this.read()
    if (now.text === target.text) restyle(text, markChanges(now, target))
    this.copy.commit()
    for (const binder of others) binder.afterRemote(true)
  }

  write(next: SharedRowText, caret: number | null): void {
    const text = this.text()
    if (text === null) return
    const before = this.read()
    const splice = spliceOf(before.text, next.text, caret)
    if (splice === null && sameRow(before, next)) return
    this.change(text, () => {
      if (splice !== null) text.splice(splice.at, splice.remove, splice.insert)
      return next
    })
  }

  anchor(start: number, end: number): SharedAnchor {
    // The caret's rule: held by the character on its left, so text typed at it stays after it.
    const caret = (at: number): AnchorEnd => ({ cursor: at > 0 ? this.copy.cursorAt(this.id, at - 1, 1) : undefined, at })
    if (start === end) return { start: caret(start), end: caret(end) }
    // A selection's start is held by its first character, so text typed at its start stays before it.
    return { start: { cursor: this.copy.cursorAt(this.id, start, -1), at: start }, end: caret(end) }
  }

  resolve(anchor: SharedAnchor): [number, number] {
    const where = (end: AnchorEnd): number => {
      if (end.cursor === undefined) return end.at
      const at = this.copy.positionOf(end.cursor)
      end.cursor.free()
      end.cursor = undefined
      return at ?? end.at
    }
    const start = where(anchor.start)
    const end = anchor.end === anchor.start ? start : where(anchor.end)
    return [start, Math.max(start, end)]
  }

  hold(start: number, end: number): SharedHold {
    const begun: HoldStart = { base: this.read(), start, end, from: this.anchor(start, start), to: end === start ? null : this.anchor(end, end) }
    return { land: (final, caret) => this.land(begun, final, caret) }
  }

  /** What a hold's editor typed, written at the places taken when it began: as far from them as it was then. */
  private land(begun: HoldStart, final: SharedRowText, caret: number | null): number | null {
    const from = this.resolve(begun.from)[0]
    const to = begun.to === null ? from : this.resolve(begun.to)[0]
    const splice = spliceOf(begun.base.text, final.text, caret)
    const text = this.text()
    const length = this.read().text.length
    if (splice === null || text === null) return caret === null ? null : clamp(from + caret - begun.start, 0, length)
    const at = clamp(from + splice.at - begun.start, 0, length)
    const until = clamp(to + splice.at + splice.remove - begun.end, at, length)
    this.change(text, () => {
      text.splice(at, until - at, splice.insert)
      return landedSpans(this.read(), final, at, splice.at, splice.insert.length)
    })
    return caret === null ? null : clamp(at + caret - splice.at, 0, this.read().text.length)
  }

  bind(binder: SharedBinder): () => void {
    const { bindings } = this.copy
    const binding: Binding = { binder, via: this }
    const set = bindings.get(this.id) ?? new Set<Binding>()
    set.add(binding)
    bindings.set(this.id, set)
    return () => {
      const now = bindings.get(this.id)
      now?.delete(binding)
      if (now?.size === 0) bindings.delete(this.id)
    }
  }

  setCaret(start: number, end: number): void {
    this.copy.setCaret(this.id, start, end)
  }

  clearCaret(): void {
    this.copy.clearCaret()
  }

  carets(): SharedCaret[] {
    return this.copy.carets(this.id)
  }
}

/** The window's copies: which node holds a row, and each node's copy. */
class Copies implements SharedReplica, SharedTextSteps {
  /** The shared nodes, each with what this person may do in it; null until the first answer. */
  private nodes: ReadonlyMap<string, MemberRole> | null = null
  private asking = false
  private stopChanged: (() => void) | null = null
  /** Each row asked about: the node that holds it, or null for none. */
  private readonly homes = new Map<string, string | null>()
  private readonly asked = new Set<string>()
  private readonly copies = new Map<string, NodeCopy>()
  private readonly watchers = new Set<() => void>()
  private readonly markWatchers = new Set<() => void>()
  private readonly labels = new Map<string, string | null>()
  private readonly labelling = new Set<string>()

  constructor(private readonly deps: ReplicaDeps) {}

  row(id: string): SharedRow | null {
    const node = this.homeOf(id)
    const copy = node === null ? undefined : this.copies.get(node)
    if (copy?.state !== 'open' || !copy.holds(id)) return null
    return new RowHandle(copy, id)
  }

  watch(callback: () => void): () => void {
    this.watchers.add(callback)
    return () => {
      this.watchers.delete(callback)
    }
  }

  private tell(): void {
    for (const callback of [...this.watchers]) callback()
  }

  people(node: string): SharedPeople | null {
    const nodes = this.nodes
    if (nodes === null) this.askNodes()
    if (nodes?.has(node) !== true) return null
    const copy = this.copyOf(node)
    return copy.state === 'open' ? copy.people() : null
  }

  watchMarks(callback: () => void): () => void {
    this.markWatchers.add(callback)
    return () => {
      this.markWatchers.delete(callback)
    }
  }

  private tellMarks(): void {
    for (const callback of [...this.markWatchers]) callback()
  }

  /** The node that holds row `id`, as far as the window knows now; asks what it doesn't know. */
  private homeOf(id: string): string | null {
    const nodes = this.nodes
    if (nodes === null) {
      this.askNodes()
      return null
    }
    if (nodes.size === 0) return null
    const cached = this.homes.get(id)
    if (cached === null) return null
    const known = cached ?? (nodes.has(id) ? id : this.openHolder(id))
    if (known === undefined) {
      this.askHome(id)
      return null
    }
    this.homes.set(id, known)
    this.copyOf(known)
    return known
  }

  /** The open copy that holds row `id`'s text, which answers without asking the index. */
  private openHolder(id: string): string | undefined {
    for (const copy of this.copies.values()) if (copy.state === 'open' && copy.holds(id)) return copy.node
    return undefined
  }

  private askNodes(): void {
    if (this.asking) return
    this.asking = true
    this.stopChanged ??= this.deps.bridge.onChanged(() => {
      this.asking = false
      this.askNodes()
    })
    this.deps.bridge.nodes().then(
      (nodes) => {
        this.settleNodes(nodes)
      },
      (e: unknown) => {
        console.error('[shared] the shared nodes could not be read', e)
        this.settleNodes(new Map())
      },
    )
  }

  /** Whether `copy` can go on as what this person may do in its node is `role`: one they may write in again takes that as it is. */
  private goesOn(copy: NodeCopy, role: MemberRole | undefined): boolean {
    if (role === 'edit') copy.role = role
    // One they can only view from now on opens anew: it may hold what they typed as the word came, which the main process refused.
    return role !== undefined && (copy.state === 'opening' || copy.role === role)
  }

  private settleNodes(nodes: ReadonlyMap<string, MemberRole>): void {
    this.nodes = nodes
    for (const [node, copy] of this.copies) {
      if (this.goesOn(copy, nodes.get(node))) continue
      copy.close()
      this.copies.delete(node)
    }
    // A row the window placed in no node may be in one now; one placed in a node gone is in none.
    for (const [id, home] of this.homes) if (home === null || !nodes.has(home)) this.homes.delete(id)
    this.asked.clear()
    this.tell()
    this.tellMarks()
  }

  private askHome(id: string): void {
    if (this.asked.has(id)) return
    this.asked.add(id)
    this.deps.ancestors(id).then(
      (path) => {
        const nodes = this.nodes ?? new Map<string, MemberRole>()
        const home = [...path].reverse().find((ancestor) => nodes.has(ancestor)) ?? null
        this.homes.set(id, home)
        if (home !== null) this.copyOf(home)
        if (home !== null && this.copies.get(home)?.state === 'open') this.tell()
      },
      () => {
        // why: a row the index can't place (gone, or trashed) is in no shared node.
        this.homes.set(id, null)
      },
    )
  }

  private copyOf(node: string): NodeCopy {
    const kept = this.copies.get(node)
    if (kept !== undefined) return kept
    // The history asks the copies from the first one on (D17).
    if (this.copies.size === 0) setSharedTextSteps(this)
    const copy = new NodeCopy(
      node,
      this.deps,
      () => {
        // The word may have come while it opened.
        copy.role = this.nodes?.get(node) ?? copy.role
        this.tell()
        this.tellMarks()
      },
      () => {
        this.tellMarks()
      },
    )
    this.copies.set(node, copy)
    void copy.open()
    return copy
  }

  label(id: string): string | null | undefined {
    const known = this.labels.get(id)
    if (known !== undefined || this.labels.has(id)) return known
    if (!this.labelling.has(id)) {
      this.labelling.add(id)
      void this.deps.label(id).then(
        (label) => {
          this.learnLabel(id, label)
        },
        () => {
          this.learnLabel(id, null)
        },
      )
    }
    return undefined
  }

  private learnLabel(id: string, label: string | null): void {
    this.labelling.delete(id)
    this.labels.set(id, label)
    for (const copy of this.copies.values()) copy.relabel(id)
    this.tellMarks()
  }

  // --- the history's questions (D17) ---------------------------------------------

  // A row is its copy's while an editor is bound to it: until then, and after, its editor saves as a private row's does.
  nodeOf(blockId: string): string | null {
    for (const copy of this.copies.values()) if (copy.state === 'open' && copy.bindings.has(blockId)) return copy.node
    return null
  }

  end(blockId: string): boolean {
    const node = this.nodeOf(blockId)
    const copy = node === null ? undefined : this.copies.get(node)
    if (copy === undefined) return false
    // An editor writes a change into the copy a turn after it is made. A key that ends its own step (Cmd+B, a link over
    // a selection) ends it before that turn, so the change goes in now: later, it would be a step the history never recorded.
    for (const { binder } of [...(copy.bindings.get(blockId) ?? [])]) binder.flush()
    return copy.endStep()
  }

  apply(node: string, dir: 'undo' | 'redo'): { blockId: string; from: string; to: string } | null {
    const copy = this.copies.get(node)
    const row = copy?.step(dir).row ?? null
    if (copy === undefined || row === null) return null
    const labelOf = (pill: string): string => this.label(pill) ?? PRIVATE_NODE_LABEL
    const kind = copy.kindOf(row.id)
    return { blockId: row.id, from: fromSharedText(row.was, labelOf, kind), to: fromSharedText(row.now, labelOf, kind) }
  }

  undo(node: string): boolean {
    return this.copies.get(node)?.step('undo').moved ?? false
  }

  redo(node: string): boolean {
    return this.copies.get(node)?.step('redo').moved ?? false
  }
}

/** The window's copies over `deps`. */
export function createSharedReplica(deps: ReplicaDeps): SharedReplica {
  return new Copies(deps)
}

/** A node's label for a mention, as the index gives it; null for a node it doesn't hold. */
async function indexLabel(id: string): Promise<string | null> {
  try {
    const block = await rawLocalDataService.getBlock(id)
    return labelOf(block.content, block.kind, flattenOrgLabel)
  } catch {
    // why: a node the index doesn't hold is another member's private node (D4).
    return null
  }
}

let windowCopies: SharedReplica | null = null

/** The window's sharing calls, with which nodes are shared read from the window's store, which asks nothing. */
function windowBridge(): SharedBridge {
  const store = windowSharedNodes()
  return {
    ...sharedIpc,
    nodes: () => Promise.resolve(store.roles()),
    onChanged: store.subscribe,
  }
}

/** This window's copies, over the preload bridge. Nothing is asked until a row is. */
export function windowReplica(): SharedReplica {
  windowCopies ??= createSharedReplica({
    bridge: windowBridge(),
    load: () => import('loro-crdt/base64'),
    ancestors: (id) => rawLocalDataService.getBlockAncestors(id),
    label: indexLabel,
  })
  return windowCopies
}
