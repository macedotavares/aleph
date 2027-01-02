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
  dateLabelOfId,
  fromSharedText,
  labelOf,
  markChanges,
  PRIVATE_NODE_LABEL,
  roundTrips,
  SHARED_BLOCKS,
  SHARED_CHANGE_SECONDS,
  SHARED_MEMBERS,
  SHARED_TEXT,
  SHARED_TEXT_STYLES,
  sharedRowOfDelta,
  spliceOf,
  toSharedText,
  type BlockKind,
  type MemberRole,
  type OutlineOp,
  type PublicKeyHex,
  type SharedNodePresence,
  type SharedRowText,
  type SignedProfile,
} from '@aleph/shared'
import type * as LoroBase64 from 'loro-crdt/base64'
import { sharedIpc, type SharedBridge } from '../lib/shared-ipc.js'
import { flattenOrgLabel } from '@aleph/org'
import { setSharedLater, type SharedLater } from './history/shared-later.js'
import { setSharedTextSteps, type SharedTextSteps } from './history/shared-text-step.js'
import { rawLocalDataService } from './local-data-service.js'
import { CaretCarry } from './shared-carry.js'
import { windowSharedNodes } from './shared-nodes.js'
import { restyle, RowHandle, sameRow, type Binding, type SharedBinder, type SharedCaret, type SharedRow } from './shared-row.js'

type Loro = typeof LoroBase64

/** How long another member's caret stays after its last word, in milliseconds (D18). */
const PRESENCE_MS = 30_000
/** The least time between two presence updates this window sends, in milliseconds (D18). */
const PRESENCE_EVERY_MS = 50
/** How often a caret that stays put is said again, so it outlives `PRESENCE_MS` while its editor keeps it. */
const PRESENCE_KEEP_MS = 15_000
/** As many steps as the app's history keeps (`history-store.ts`). */
const UNDO_STEPS = 500
/**
 * The origin of the operations an edit at the key writes into a copy (SN2
 * step 4): a row it makes, a text it sets. The window's undo manager leaves
 * them out, since the edit's step in the app's history takes them back.
 */
const AT_KEY = 'at-key'

/** A time as the files and a row's record keep it: to the minute. */
const minute = (ms: number): number => Math.floor(ms / 60_000) * 60_000

/** What a copy knows of a shared node's people (D18, D30). */
export interface SharedPeople {
  /** Each member's name, from the card the node's document holds for them, by person key. */
  names: ReadonlyMap<PublicKeyHex, string>
  /** The people with a caret in the node now, from another window or another computer. */
  here: ReadonlySet<PublicKeyHex>
}

/** The window's copies of shared nodes. */
export interface SharedReplica {
  /** The row `id` of a shared node, from its copy; null where it isn't shared, while the window doesn't know yet, and for a row whose text the node doesn't share. */
  row(id: string): SharedRow | null
  /** Whether an open copy holds the row `id` now, asking nothing: a row made at the key is held from its first frame (SN2 step 4). */
  holdsNow(id: string): boolean
  /** Whether the window knows, asking nothing, that row `id` is in a shared node: a node itself, a row an open copy holds, or one it placed in a node before. */
  inNodeNow(id: string): boolean
  /** Called each time `row(id)` may answer differently: a copy opened, the shared nodes changed. Returns the way to stop. */
  watch(callback: () => void): () => void
  /** A node's label for a mention, from the index: undefined while it is asked, null for a node this workspace doesn't hold (D4). */
  label(id: string): string | null | undefined
  /** What the copy of node `node` knows of its people; null while the window has no copy of it open. Asking opens one. */
  people(node: string): SharedPeople | null
  /** Called each time what a row's marks read may answer differently: `people`, a row's `carets` or a mention's `label` (a copy opened, a card written, a caret came, moved or went, a label learnt). Returns the way to stop. */
  watchMarks(callback: () => void): () => void
  /**
   * What an edit at the key (Enter, a merge, an undo of either) writes into
   * the copies of the shared nodes its rows are in, before it is sent (SN2
   * step 4). A row it makes gets its record, so its editor binds as it
   * mounts, and a row whose text it sets reads so in the copy before its
   * editor is drawn again. Both are this window's own operations, which no
   * undo of its typing takes back: the edit's step in the app's history
   * does. The main process then finds the record made, and writes the row's
   * place. The rows given a record.
   */
  atKey(writes: AtKeyWrites): string[]
  /** Undoes this window's last step in node `node`; whether anything changed. */
  undo(node: string): boolean
  /** Redoes it. */
  redo(node: string): boolean
}

/** A row an edit at the key makes under a row of a shared node (SN2 step 4). */
interface MadeRow {
  id: string
  /** The row it is made under. */
  parent: string
  /** Its text, as the row stores it. */
  content: string
  /** When it was made, ms. */
  at: number
}

/** What an edit at the key writes into the copies of the shared nodes its rows are in, before it is sent. */
interface AtKeyWrites {
  made: readonly MadeRow[]
  /** The rows whose text it sets, each with the text as the row stores it. */
  texts: ReadonlyArray<{ id: string; content: string }>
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
  /** The carets that wait for the row a split moved their letters into (#2356). */
  readonly carry: CaretCarry = new CaretCarry(
    (row, start, end) => {
      const handle = new RowHandle(this, row)
      const anchor = handle.anchor(start, end)
      return { resolve: () => handle.resolve(anchor) }
    },
    (row) => [...(this.bindings.get(row) ?? [])].map((b) => b.binder),
  )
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
      if (batch.by === 'import') this.noteBegun(batch.events)
      if (batch.events.some((event) => event.path[0] === SHARED_MEMBERS)) this.stirred()
    })
    doc.subscribeLocalUpdates((update) => {
      this.deps.bridge.send(this.node, update)
    })
    this.undoer = new loro.UndoManager(doc, {
      mergeInterval: 0,
      maxUndoSteps: UNDO_STEPS,
      excludeOriginPrefixes: [AT_KEY],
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

  /** Tells the carry which rows' texts began in a change from elsewhere: all there is in them was put in by it. */
  private noteBegun(events: readonly LoroBase64.LoroEvent[]): void {
    for (const { path, diff } of events) {
      const id = rowOfTextPath(path)
      if (id === null || diff.type !== 'text') continue
      const put = diff.diff.map((part) => part.insert ?? '').join('')
      if (put !== '' && put === this.read(id).text) this.carry.textBegan(id, put)
    }
  }

  close(): void {
    if (this.state === 'closed') return
    this.carry.drop()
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

  /**
   * A caret at the shared offset `at`, held by the character on its left (D15):
   * text typed at it stays after it. A caret at the row's start has no
   * character on its left and no cursor: it stays at the start (#2342).
   */
  caretCursor(id: string, at: number): LoroBase64.Cursor | undefined {
    return at > 0 ? this.cursorAt(id, at - 1, 1) : undefined
  }

  /**
   * Where a cursor stands now. Loro answers the index of the character it
   * holds: a caret's cursor, held on its right side (`caretCursor`), stands
   * one after it, and once that character is gone Loro answers its place
   * with the side -1, where the caret now stands.
   */
  positionOf(cursor: LoroBase64.Cursor): number | null {
    const pos = this.doc?.getCursorPos(cursor)
    return pos === undefined ? null : pos.offset + (pos.side === 1 ? 1 : 0)
  }

  /** Whether the character a caret's cursor is held by is gone (`positionOf`). */
  isGone(cursor: LoroBase64.Cursor): boolean {
    return this.doc?.getCursorPos(cursor)?.side === -1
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

  /** Whether this window may write into the copy now. */
  private writes(): boolean {
    return this.state === 'open' && this.role === 'edit' && this.doc !== null
  }

  /** `run`'s operations, committed as an edit at the key's: kept out of this window's undo manager. */
  private atKey(run: (doc: LoroBase64.LoroDoc) => void): void {
    const doc = this.doc
    if (doc === null) return
    // What the editors wrote before is committed apart, so their typing keeps its own step.
    doc.commit()
    run(doc)
    doc.commit({ origin: AT_KEY })
  }

  /**
   * Writes the record of a row an edit at the key makes, as the main process
   * writes one (`writeRowRecord`): its times and its text, in the containers
   * Loro names by the row's id, so the main process's own write, were it to
   * come first, would be the same record. Whether it wrote: nothing for a row
   * the copy holds, or whose text doesn't come back exactly from the shared
   * form (a mention, which only the index can label), which the main process
   * writes as it writes any row.
   */
  make(row: MadeRow): boolean {
    if (!this.writes() || this.holds(row.id) || !roundTrips(row.content, () => null, null)) return false
    const target = toSharedText(row.content, null)
    this.atKey((doc) => {
      const blocks = doc.getMap(SHARED_BLOCKS)
      const record = blocks.ensureMergeableMap(row.id)
      record.set('created', minute(row.at))
      record.set('updated', minute(row.at))
      const text = record.ensureMergeableText(SHARED_TEXT)
      if (target.text !== '') text.insert(0, target.text)
      restyle(text, markChanges({ text: target.text, spans: [] }, target))
      text.free()
      record.free()
      blocks.free()
    })
    return true
  }

  /** Sets the text of a row the copy holds to `content`, as an edit at the key sets it: one splice, and the marks that differ. */
  setText(id: string, content: string): void {
    const text = this.writes() ? this.textOf(id) : null
    if (text === null) return
    const now = this.read(id)
    const target = toSharedText(content, this.kindOf(id))
    if (sameRow(now, target)) return
    this.atKey(() => {
      const splice = spliceOf(now.text, target.text, null)
      if (splice !== null) text.splice(splice.at, splice.remove, splice.insert)
      restyle(text, markChanges(this.read(id), target))
    })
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
    this.carry.settle()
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
    // A caret is kept as this window's editor keeps its own (`RowHandle.anchor`, D15): after the character on its
    // left, and at the row's start with no cursor, read as the start; a selection's start before the one on its right.
    const head = this.caretCursor(want.row, want.end)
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

/** Whether the row's text holds a mention of the node `id`. */
function mentions(row: SharedRowText, id: string): boolean {
  return row.spans.some((span) => span.kind === 'pill' && span.id === id)
}

/** The window's copies: which node holds a row, and each node's copy. */
class Copies implements SharedReplica, SharedTextSteps, SharedLater {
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

  holdsNow(id: string): boolean {
    const node = this.homes.get(id)
    const copy = typeof node === 'string' ? this.copies.get(node) : undefined
    return copy?.state === 'open' && copy.holds(id)
  }

  inNodeNow(id: string): boolean {
    return this.nodeNow(id) !== undefined
  }

  /** The node that holds row `id`, as far as the window knows without asking; undefined for none it knows of. */
  private nodeNow(id: string): string | undefined {
    return this.homes.get(id) ?? (this.nodes?.has(id) === true ? id : this.openHolder(id))
  }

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
    // The history asks the copies from the first one on (D17, D45).
    if (this.copies.size === 0) {
      setSharedTextSteps(this)
      setSharedLater(this)
    }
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

  atKey(writes: AtKeyWrites): string[] {
    const made: string[] = []
    for (const row of writes.made) {
      const node = this.homeOf(row.parent)
      const copy = node === null ? undefined : this.copies.get(node)
      if (node === null || copy === undefined || !copy.holds(row.parent) || !copy.make(row)) continue
      this.homes.set(row.id, node)
      made.push(row.id)
    }
    for (const { id, content } of writes.texts) {
      const node = this.homeOf(id)
      if (node !== null) this.copies.get(node)?.setText(id, content)
    }
    // An editor that asked about a made row before its record was written binds now.
    if (made.length > 0) this.tell()
    return made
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

  // A step on rows of a shared node is checked against the others' changes since it was made (D45).
  pointOf(rows: readonly string[]): { node: string; point: Uint8Array } | null {
    for (const id of rows) {
      const node = this.nodeNow(id)
      const copy = node === undefined ? undefined : this.copies.get(node)
      if (copy?.state === 'open' && copy.doc !== null) return { node: copy.node, point: copy.doc.oplogVersion().encode() }
    }
    return null
  }

  async later(node: string, point: Uint8Array, rows: readonly string[]): Promise<string[]> {
    const keys = await this.deps.bridge.later(node, point, rows)
    const copy = this.copies.get(node)
    const names = copy?.state === 'open' ? copy.people().names : undefined
    return keys.map((key) => names?.get(key) ?? '')
  }

  redo(node: string): boolean {
    return this.copies.get(node)?.step('redo').moved ?? false
  }
}

/** The window's copies over `deps`. */
export function createSharedReplica(deps: ReplicaDeps): SharedReplica {
  return new Copies(deps)
}

/** A node's label for a mention, as the index gives it; a date's own words, whether or not the index holds it; null for a node it doesn't hold. */
async function indexLabel(id: string): Promise<string | null> {
  const date = dateLabelOfId(id)
  if (date !== null) return date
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

/**
 * What an edit at the key writes into this window's copies of shared nodes
 * before it is sent (SN2 step 4, `SharedReplica.atKey`): the rows it makes
 * under a shared row, and the texts it sets. A row that carries a task or a
 * note, and a text that changes a row's kind, are the main process's to
 * write. Where no node is shared, nothing is asked.
 */
export function writeAtKey(ops: readonly OutlineOp[]): void {
  if (windowSharedNodes().roles().size === 0) return
  const made: MadeRow[] = []
  const texts: Array<{ id: string; content: string }> = []
  for (const op of ops) {
    if (op.kind === 'create' && op.parentId !== null && op.task === null && op.note === undefined)
      made.push({ id: op.blockId, parent: op.parentId, content: op.content, at: op.at })
    if (op.kind === 'text' && op.rowKind === undefined) texts.push({ id: op.blockId, content: op.content })
  }
  if (made.length > 0 || texts.length > 0) windowReplica().atKey({ made, texts })
}
