// A shared node's document on this computer (docs/plans/shared-node.md,
// D1, D2, D7, D42): one Loro document in the shape of one bucket of the
// workspace's document (`@aleph/shared`'s `shared-document.ts`), kept in a
// store of one bucket in app data.
//
//   blocks    each row's record, a map: `created` and `updated` to the minute,
//             `kind` where the row has one, and `text`, a Loro text whose
//             formatting is marks (D3). A row whose stored text doesn't come
//             back exactly from the shared form has no `text`, and is never
//             written from the document.
//   lists     each row's child list, a movable list of entries, in order. An
//             entry marked `r` names a row whose heading the node's file
//             doesn't write: its record is not here.
//   members   each member's signed profile card, by their person key (D30).
//
// A row made, taken away or moved in the index is written here by
// `translate.ts` (SN2): its record with `putRow`, its parent's list with
// `setChildren`. Beside each list the store keeps it as this computer's index
// last held it (`listed`), which is what tells a row someone else added from
// one this computer took away.
//
// What reaches the document reaches the store at `save`, which the service
// calls before it writes down any number it heard: the store is never behind
// what the numbers say it holds. Every container's handle is let go as soon
// as it is read, as the workspace's document does (`../document/loro.ts`).

import {
  fromSharedText,
  markChanges,
  SHARED_BLOCKS,
  SHARED_CHANGE_SECONDS,
  SHARED_LISTS,
  SHARED_MEMBERS,
  SHARED_TEXT,
  SHARED_TEXT_STYLES,
  sharedRowOfDelta,
  toSharedText,
  type BlockKind,
  type DocumentEntry,
  type LabelOf,
  type PublicKeyHex,
  type SharedRowText,
  type SignedProfile,
} from '@aleph/shared'
import { newPeer } from '../document/device.js'
import { loro, release, type Loro } from '../document/loro.js'
import { nameChanges, noNames, type DocumentNames } from '../document/applier.js'
import { BucketStore } from '../document/store.js'
import { listOf, setList } from '../document/list-set.js'

/** The one bucket the store holds. */
const BUCKET = 0

/** The rows a seed writes between two words of how far it has got. */
const SEED_TELLS = 128

/** A point of the document's history, as Loro names one. */
export type DocumentPoint = Loro.OpId[]

/** A run of one peer's operations as Loro keeps it, for History (`versions.ts`): the counter it ends before, when it began, and the rows whose text it changed. */
export interface DocumentChange {
  peer: string
  end: number
  at: number
  rows: string[]
}

/** A row as it is seeded: its text as the index stores it, or null for a row that doesn't come back exactly from the shared form. */
export interface SeedRow {
  id: string
  created: number
  updated: number
  kind: string | null
  content: string | null
  children: DocumentEntry[]
}

/** A row's record as the index gives it: `SeedRow` without its list. */
export type RowRecord = Omit<SeedRow, 'children'>

/** What an import changed beside the rows' text: the rows whose list it changed, and the rows whose record it made or took away. */
export interface TakenStructure {
  lists: string[]
  rows: string[]
}

/** A run of one peer's operations, as a record carries it (D7): the bytes, and the counter it ends before. */
export interface OwnSpan {
  bytes: Uint8Array
  end: number
}

const sameConfig = (doc: Loro.LoroDoc): Loro.LoroDoc => {
  doc.configTextStyle(SHARED_TEXT_STYLES)
  doc.setRecordTimestamp(true)
  doc.setChangeMergeInterval(SHARED_CHANGE_SECONDS)
  return doc
}

/** The Loro peers whose operations `bytes` holds, read by taking them into an empty document; null for bytes that are no update. */
export function peersIn(bytes: Uint8Array): string[] | null {
  const probe = new loro.LoroDoc()
  try {
    const status = probe.import(bytes)
    return [...new Set([...status.success.keys(), ...(status.pending?.keys() ?? [])])].map(String)
  } catch {
    // why: bytes Loro can't read are no update, which the caller refuses.
    return null
  } finally {
    probe.free()
  }
}

/** How far the update or snapshot `bytes` goes: for each Loro peer it holds operations of, the counter they start at and the one past the last. */
export function spansIn(bytes: Uint8Array): Map<string, { from: number; end: number }> {
  const { partialStartVersionVector: starts, partialEndVersionVector: ends } = loro.decodeImportBlobMeta(bytes, true)
  const from = starts.toJSON()
  return new Map([...ends.toJSON()].map(([peer, end]) => [peer, { from: from.get(peer) ?? 0, end }]))
}

/** A JSON text as the plain value a Loro map keeps. */
const valueOf = (json: string): Loro.Value => JSON.parse(json) as Loro.Value

/** Fills the empty Loro text `text` to read as `target`, as a build does for each row: no diff, and no reading back of what was just written. */
function fillText(text: Loro.LoroText, target: SharedRowText): void {
  if (target.text !== '') text.insert(0, target.text)
  for (const mark of markChanges({ text: target.text, spans: [] }, target).set) text.mark({ start: mark.start, end: mark.end }, mark.key, mark.value)
}

/** Sets the Loro text `text` to read as `target`: its characters by Loro's own diff, then the marks that differ. */
function writeText(text: Loro.LoroText, target: SharedRowText): void {
  if (text.toString() !== target.text) text.update(target.text)
  const { set, clear } = markChanges(sharedRowOfDelta(text.toDelta()), target)
  for (const mark of clear) text.unmark({ start: mark.start, end: mark.end }, mark.key)
  for (const mark of set) text.mark({ start: mark.start, end: mark.end }, mark.key, mark.value)
}

/** Writes a row's record: its times, its kind, and its text where it has one. */
function writeRowRecord(blocks: Loro.LoroMap, row: RowRecord): void {
  const record = blocks.ensureMergeableMap(row.id)
  record.set('created', row.created)
  record.set('updated', row.updated)
  if (row.kind !== null) record.set('kind', row.kind)
  if (row.content !== null) {
    const text = record.ensureMergeableText(SHARED_TEXT)
    const target = toSharedText(row.content, row.kind as BlockKind | null)
    if (text.length === 0) fillText(text, target)
    else writeText(text, target)
    text.free()
  }
  record.free()
}

/** The keys of a map an event says changed, when the event is the map's own. */
const keysChanged = (diff: Loro.Diff): string[] => (diff.type === 'map' ? Object.keys(diff.updated) : [])

/** Whether a path in the document leads to a row's text: the row, else null. */
const rowOf = (path: Array<string | number> | undefined): string | null => {
  const [top, id, key] = path ?? []
  return top === SHARED_BLOCKS && typeof id === 'string' && key === SHARED_TEXT ? id : null
}

/** What `read` makes of the record `doc` holds of the row `id`; null for a row it holds none of. */
function recordIn<T>(doc: Loro.LoroDoc, id: string, read: (record: Loro.LoroMap) => T): T | null {
  const blocks = doc.getMap(SHARED_BLOCKS)
  const record: unknown = blocks.get(id)
  try {
    return record instanceof loro.LoroMap ? read(record as Loro.LoroMap) : null
  } finally {
    release(record)
    blocks.free()
  }
}

/** The text `doc` holds of the row `id`, as the index stores one; null for a row it holds no text of. */
const contentIn = (doc: Loro.LoroDoc, id: string, labelOf: LabelOf): string | null =>
  recordIn(doc, id, (record) => {
    const text: unknown = record.get(SHARED_TEXT)
    const kind = record.get('kind')
    try {
      if (!(text instanceof loro.LoroText)) return null
      return fromSharedText(sharedRowOfDelta(text.toDelta()), labelOf, typeof kind === 'string' ? (kind as BlockKind) : null)
    } finally {
      release(text)
    }
  })

/** The text a row's projection record keeps; null for a record that keeps none. */
function keptText(names: string): string | null {
  try {
    const kept = JSON.parse(names) as { text?: unknown } | null
    return typeof kept?.text === 'string' ? kept.text : null
  } catch {
    // why: a record that is no JSON keeps no text, and the edit is then written where the document stands.
    return null
  }
}

const sameRow = (a: SharedRowText, b: SharedRowText): boolean => JSON.stringify(a) === JSON.stringify(b)

/** The text in a row's own copy, for a merge of two edits of it. */
const ROW = 'row'

/**
 * `ours` and `theirs`, two edits of the row's text `base`, merged as Loro
 * merges two copies that each made one, in a document that holds the row
 * alone: the work follows the row's length, where a fork of the whole
 * document at the row's last write held the main process 240 to 740 ms at
 * 10,000 rows.
 */
function mergeRow(base: SharedRowText, ours: SharedRowText, theirs: SharedRowText): SharedRowText {
  const one = sameConfig(new loro.LoroDoc())
  const text = one.getText(ROW)
  writeText(text, base)
  one.commit()
  const from = one.oplogVersion()
  const other = sameConfig(one.fork())
  other.setPeerId(newPeer())
  const otherText = other.getText(ROW)
  try {
    writeText(otherText, theirs)
    other.commit()
    writeText(text, ours)
    one.commit()
    one.import(other.export({ mode: 'update', from }))
    return sharedRowOfDelta(text.toDelta())
  } finally {
    release(otherText)
    release(text)
    other.free()
    one.free()
  }
}

/** A row's record written into `doc` where it holds none: whether it was written. */
export function putRowIn(doc: Loro.LoroDoc, row: RowRecord): boolean {
  if (recordIn(doc, row.id, () => true) === true) return false
  const blocks = doc.getMap(SHARED_BLOCKS)
  try {
    writeRowRecord(blocks, row)
  } finally {
    blocks.free()
  }
  return true
}

/** A row's record and its list taken out of `doc`: whether it held either. */
export function dropRowIn(doc: Loro.LoroDoc, id: string): boolean {
  let held = false
  for (const name of [SHARED_BLOCKS, SHARED_LISTS]) {
    const map = doc.getMap(name)
    const had: unknown = map.get(id)
    if (had !== undefined) {
      map.delete(id)
      held = true
    }
    release(had)
    map.free()
  }
  return held
}

/** Whether `value` is one head of a point as `markPoint` writes it: a peer and a counter. */
function isHead(value: unknown): value is Loro.OpId {
  if (typeof value !== 'object' || value === null) return false
  const { peer, counter } = value as { peer?: unknown; counter?: unknown }
  return typeof peer === 'string' && typeof counter === 'number'
}

export class SharedDocument {
  private readonly store: BucketStore
  private doc: Loro.LoroDoc
  private unsubscribe: () => void
  /** The rows whose text an import changed, read from its events, which Loro delivers as the import runs. */
  private readonly changed = new Set<string>()
  /** The rows whose list an import changed, and the rows whose record it made or took away, until `structureTaken` reads them. */
  private readonly listsChanged = new Set<string>()
  private readonly rowsChanged = new Set<string>()
  /** The version the store holds. */
  private saved: Loro.VersionVector
  /** An import since the last save left operations waiting for ones they build on. */
  private waiting = false

  constructor(path: string, peer: bigint = newPeer()) {
    // The document keeps its own updates at each save: the translator's and the repairs' writes wait for it.
    this.store = new BucketStore(path, peer, 1, true)
    this.doc = sameConfig(this.store.doc(BUCKET))
    this.saved = this.doc.oplogVersion()
    this.unsubscribe = this.listen()
  }

  /** Hears which rows' text each import changes. */
  private listen(): () => void {
    return this.doc.subscribe((batch) => {
      for (const event of batch.events) {
        const id = rowOf(event.path)
        if (id !== null) this.changed.add(id)
        if (batch.by === 'import') this.structure(event.path, event.diff)
      }
    })
  }

  /** Notes what an import's event changed of the lists and of the records. */
  private structure(path: Array<string | number>, diff: Loro.Diff): void {
    const [top, id] = path
    if (top === SHARED_LISTS) for (const parent of typeof id === 'string' ? [id] : keysChanged(diff)) this.listsChanged.add(parent)
    else if (top === SHARED_BLOCKS && id === undefined) for (const row of keysChanged(diff)) this.rowsChanged.add(row)
  }

  /** What the imports since the last call changed beside the rows' text: read and cleared. */
  structureTaken(): TakenStructure {
    const taken = { lists: [...this.listsChanged].sort(), rows: [...this.rowsChanged].sort() }
    this.listsChanged.clear()
    this.rowsChanged.clear()
    return taken
  }

  /** This document's own Loro peer, as a record names one. */
  get peer(): string {
    return String(this.store.peer)
  }

  private record<T>(id: string, read: (record: Loro.LoroMap) => T): T | null {
    return recordIn(this.doc, id, read)
  }

  /** Whether the document holds a record of the row `id`. */
  has(id: string): boolean {
    return this.record(id, () => true) === true
  }

  /** How many rows the document holds a record of. */
  size(): number {
    const blocks = this.doc.getMap(SHARED_BLOCKS)
    try {
      return blocks.size
    } finally {
      blocks.free()
    }
  }

  /** The rows the document holds a record of, in id order. */
  rows(): string[] {
    const blocks = this.doc.getMap(SHARED_BLOCKS)
    try {
      return (blocks.keys() as string[]).sort()
    } finally {
      blocks.free()
    }
  }

  /** What a row's record says beside its text: when it was made and edited, and its kind. */
  facts(id: string): { created: number; updated: number; kind: string | null } | null {
    return this.record(id, (record) => {
      const [created, updated, kind] = [record.get('created'), record.get('updated'), record.get('kind')]
      return {
        created: typeof created === 'number' ? created : 0,
        updated: typeof updated === 'number' ? updated : 0,
        kind: typeof kind === 'string' ? kind : null,
      }
    })
  }

  /** A row's child list, in order: empty for a row with none. */
  children(id: string): DocumentEntry[] {
    const lists = this.doc.getMap(SHARED_LISTS)
    const list: unknown = lists.get(id)
    try {
      return list instanceof loro.LoroMovableList ? (list.toJSON() as DocumentEntry[]) : []
    } finally {
      release(list)
      lists.free()
    }
  }

  /** A row's text as the index stores it, a mention labelled by `labelOf`; null for a row the document holds no text of. */
  rowContent(id: string, labelOf: LabelOf): string | null {
    return contentIn(this.doc, id, labelOf)
  }

  /**
   * Writes the rows a node is shared with, once, as this computer's own
   * operations (D6): each row's record and child list, and the owner's card.
   * `each` hears how many rows are written, every `SEED_TELLS` of them.
   */
  seed(rows: readonly SeedRow[], owner: SignedProfile, each?: (done: number) => void): void {
    const blocks = this.doc.getMap(SHARED_BLOCKS)
    const lists = this.doc.getMap(SHARED_LISTS)
    let done = 0
    try {
      for (const row of rows) {
        if (++done % SEED_TELLS === 0) each?.(done)
        writeRowRecord(blocks, row)
        if (row.children.length === 0) continue
        const list = lists.ensureMergeableMovableList(row.id)
        for (const entry of row.children) list.push(entry)
        list.free()
      }
    } finally {
      blocks.free()
      lists.free()
    }
    this.setMember(owner)
  }

  /**
   * Writes the record of a row made in the index, or moved into the node, as
   * this computer's own operation: nothing where the document holds one.
   * Whether it wrote.
   */
  putRow(row: RowRecord): boolean {
    return putRowIn(this.doc, row)
  }

  /** Takes away the record and the list of a row that left the node, as this computer's own operation. Whether it held either. */
  dropRow(id: string): boolean {
    return dropRowIn(this.doc, id)
  }

  /**
   * Sets a row's child list to `target` by the fewest deletes, inserts and
   * moves, as this computer's own operations. An entry new to the list takes
   * what `moved` gives it: where it came from. The list as it stands after.
   */
  setChildren(parent: string, target: readonly DocumentEntry[], moved: (b: string) => Partial<DocumentEntry> | null): DocumentEntry[] {
    const list = listOf(this.doc, parent, target.length > 0)
    if (list === undefined) return []
    try {
      return setList(list, target, moved)
    } finally {
      list.free()
    }
  }

  /** The rows that have a list, empty or not. */
  parents(): string[] {
    const lists = this.doc.getMap(SHARED_LISTS)
    try {
      return (lists.keys() as string[]).sort()
    } finally {
      lists.free()
    }
  }

  /** Each member's card as the document holds it, by person key. A card's signature is its reader's to check. */
  members(): Map<PublicKeyHex, SignedProfile> {
    const map = this.doc.getMap(SHARED_MEMBERS)
    try {
      return new Map(Object.entries(map.toJSON() as Record<string, SignedProfile>))
    } finally {
      map.free()
    }
  }

  /** Writes a member's card under their key, as this computer's own operation. */
  setMember(card: SignedProfile): void {
    const map = this.doc.getMap(SHARED_MEMBERS)
    try {
      map.set(card.profile.author, valueOf(JSON.stringify(card)))
    } finally {
      map.free()
    }
    this.doc.commit()
  }

  /**
   * Another copy's operations taken into the document: a window's, another
   * member's, or a checkpoint's. The rows whose text they changed. Throws for
   * bytes Loro can't read. A document that holds nothing takes a snapshot
   * whole (`takeWhole`) and tells no row of it: it had no text before.
   */
  take(update: Uint8Array): string[] {
    this.doc.commit()
    return this.takeWhole(update) ?? this.bring(update)
  }

  /** Whether operations taken in wait for ones they build on. A snapshot leaves them out. */
  get incomplete(): boolean {
    return this.doc.exportPendingUpdates() !== undefined
  }

  /** An import, with the rows whose text it changed. */
  private bring(update: Uint8Array): string[] {
    this.changed.clear()
    const status = this.doc.import(update)
    if (status.pending instanceof Map) this.waiting = true
    const ids = [...this.changed].sort()
    this.changed.clear()
    return ids
  }

  /**
   * A snapshot taken by a document that holds nothing, as a member who joins
   * takes the node's checkpoint: the store keeps it as its snapshot and the
   * document is opened from it, as a start opens one, which reads no row.
   * Taken by an import, Loro tells every row's text as changed, which held
   * the main process 210 ms at 5,000 rows, and the store kept it as an update
   * every start read through. Records that came before the checkpoint and
   * waited for it (it covers none typed while it was cut) are brought onto
   * it: the rows they changed. Null for anything else, which `take` imports.
   */
  private takeWhole(bytes: Uint8Array): string[] | null {
    if (this.doc.oplogVersion().length() > 0) return null
    try {
      if (loro.decodeImportBlobMeta(bytes, true).mode !== 'snapshot') return null
      loro.LoroDoc.fromSnapshot(bytes).free()
    } catch {
      // why: bytes that are no snapshot are `take`'s to import or refuse.
      return null
    }
    // What waits in the empty document, in memory or kept by a save: the store lets both go with it.
    const waited = this.doc.exportPendingUpdates()
    this.unsubscribe()
    this.store.transaction(() => {
      this.store.replace(BUCKET, bytes)
    })
    this.doc = sameConfig(this.store.doc(BUCKET))
    this.saved = this.doc.oplogVersion()
    this.waiting = false
    this.unsubscribe = this.listen()
    return waited === undefined ? [] : this.bring(waited)
  }

  /** The document's version now, for `updatesSince`. */
  version(): Loro.VersionVector {
    this.doc.commit()
    return this.doc.oplogVersion()
  }

  /** Everything the document gained since `version`, as one update for a window's copy. */
  updatesSince(version: Loro.VersionVector): Uint8Array {
    this.doc.commit()
    return this.doc.export({ mode: 'update', from: version })
  }

  /** Whether the document gained anything since `version`. */
  gainedSince(version: Loro.VersionVector): boolean {
    this.doc.commit()
    return version.compare(this.doc.oplogVersion()) !== 0
  }

  /** The counter each Loro peer's operations end before, by peer. */
  counters(): Map<string, number> {
    this.doc.commit()
    return this.doc.oplogVersion().toJSON()
  }

  /** The document's version now, as a point `changedSince` reads from. */
  point(): DocumentPoint {
    this.doc.commit()
    return this.doc.frontiers()
  }

  /** The document's point now as text, which a mark of a row moved out keeps (`shared_taken_out`, docs/plans/taken-out-marks.md). */
  markPoint(): string {
    return JSON.stringify(this.point())
  }

  /**
   * Whether the document holds every operation the point `json` names (`markPoint`): for each head, the document
   * counts more operations of its peer than its counter. Text that is no point, or a point that names no head, is
   * read as not included, which leaves the mark standing.
   */
  includesPoint(json: string): boolean {
    let heads: unknown
    try {
      heads = JSON.parse(json)
    } catch {
      // why: text that is no point says nothing of where the document stands.
      return false
    }
    if (!Array.isArray(heads) || heads.length === 0 || !heads.every(isHead)) return false
    const counts = this.counters()
    return heads.every((head) => (counts.get(head.peer) ?? 0) > head.counter)
  }

  /**
   * The rows whose text the document changed since it stood at `at`: none
   * when it stands there still, or took only what is no row's text (a
   * member's card). Null for a point it doesn't hold, where nothing can be said.
   */
  changedSince(at: DocumentPoint): string[] | null {
    this.doc.commit()
    try {
      if (this.doc.cmpWithFrontiers(at) === 0) return []
      // The operations since, read as they were written: Loro's own diff of two points builds the document at both (65 ms at 10,000 rows).
      const since = this.doc.exportJsonUpdates(this.doc.frontiersToVV(at), this.doc.oplogVersion())
      const containers = new Set<Loro.ContainerID>()
      for (const change of since.changes) for (const op of change.ops) containers.add(op.container)
      const ids = new Set<string>()
      for (const container of containers) {
        const id = rowOf(this.doc.getPathToContainer(container))
        if (id !== null) ids.add(id)
      }
      return [...ids].sort()
    } catch {
      // why: a point of another document's history is no point of this one.
      return null
    }
  }

  /**
   * The Loro peers, other than this person's own (`mine`), whose operations
   * since the version `since` (as Loro encodes one) changed one of `rows`
   * (D45): its record or its text, the rows under it, or where it stands, by
   * a record made or taken away, an entry placing it in a list, or a move of
   * its entry. Empty where nobody else did; null for bytes that are no
   * version of this document, where nothing can be said.
   */
  othersSince(since: Uint8Array, rows: ReadonlySet<string>, mine: (peer: string) => boolean): string[] | null {
    this.doc.commit()
    let from: Loro.VersionVector
    try {
      from = loro.VersionVector.decode(since)
    } catch {
      // why: bytes that are no version say nothing of what changed since.
      return null
    }
    try {
      const updates = this.doc.exportJsonUpdates(from, this.doc.oplogVersion())
      const table: readonly string[] = updates.peers
      const peerOf = (id: string): string => {
        const at = id.slice(id.indexOf('@') + 1)
        return table[Number(at)] ?? at
      }
      const others = new Set<string>()
      for (const change of updates.changes) {
        const peer = peerOf(change.id)
        if (mine(peer) || others.has(peer)) continue
        if (change.ops.some((op) => this.touches(op, rows, peer))) others.add(peer)
      }
      return [...others].sort()
    } catch {
      // why: a version of another document's history is no version of this one.
      return null
    } finally {
      from.free()
    }
  }

  /** Whether one operation by `peer` changed one of `rows`, by the operation's container and its content. */
  private touches(op: { container: Loro.ContainerID; content: unknown }, rows: ReadonlySet<string>, peer: string): boolean {
    const [top, id] = this.doc.getPathToContainer(op.container) ?? []
    const content = (op.content ?? {}) as { type?: string; key?: string; value?: unknown; to?: number }
    // The row's record, its text, or the list of the rows under it.
    if ((top === SHARED_BLOCKS || top === SHARED_LISTS) && typeof id === 'string' && rows.has(id)) return true
    // A record made or taken away.
    if (top === SHARED_BLOCKS && id === undefined) return typeof content.key === 'string' && rows.has(content.key)
    if (top !== SHARED_LISTS || typeof id !== 'string') return false
    // An entry placing the row in a list: a move from another list, or a row placed anew.
    if (content.type === 'insert' && Array.isArray(content.value))
      return content.value.some((entry) => typeof entry === 'object' && entry !== null && rows.has(String((entry as { b?: unknown }).b)))
    // A move inside a list: the row's entry, where that peer moved it last.
    if (content.type === 'move') {
      const entries = this.children(id)
      return entries.some((entry, at) => rows.has(entry.b) && this.lastMover(id, at) === peer)
    }
    return false
  }

  /** The peer that last moved the entry at `at` of `parent`'s list, if any did. */
  private lastMover(parent: string, at: number): string | undefined {
    const lists = this.doc.getMap(SHARED_LISTS)
    const list: unknown = lists.get(parent)
    try {
      return list instanceof loro.LoroMovableList ? list.getLastMoverAt(at) : undefined
    } finally {
      release(list)
      lists.free()
    }
  }

  /** Every change the document holds, in an order where none comes before one it builds on. */
  changes(): DocumentChange[] {
    this.doc.commit()
    const all = [...this.doc.getAllChanges()].flatMap(([peer, changes]) => changes.map((change) => ({ ...change, peer })))
    all.sort((a, b) => a.lamport - b.lamport || (a.peer < b.peer ? -1 : 1))
    return all.map(({ peer, counter, length, timestamp }) => {
      const rows = new Set<string>()
      for (const container of this.doc.getChangedContainersIn({ peer, counter }, length)) {
        const id = rowOf(this.doc.getPathToContainer(container))
        if (id !== null) rows.add(id)
      }
      return { peer, end: counter + length, at: timestamp * 1000, rows: [...rows].sort() }
    })
  }

  /** The point where each peer's operations end before the counter given; none of any other peer's. */
  pointOf(counters: ReadonlyMap<string, number>): DocumentPoint {
    const upTo = new loro.VersionVector(new Map(counters) as Map<Loro.PeerID, number>)
    try {
      return this.doc.vvToFrontiers(upTo)
    } finally {
      upTo.free()
    }
  }

  /**
   * Each row's text as the document held it at `point`; null for a point it
   * doesn't hold. The past is built again from the operations up to there:
   * Loro's own way back (`forkAt`, `checkout`) works out each row against each
   * change, 71 s at 10,000 rows and 20,000 changes, where this takes 0.2 s.
   */
  textsAt(point: DocumentPoint, labelOf: LabelOf): Map<string, string> | null {
    this.doc.commit()
    const past = sameConfig(new loro.LoroDoc())
    try {
      const upTo = this.doc.frontiersToVV(point)
      const spans = [...upTo.toJSON()].map(([peer, len]) => ({ id: { peer, counter: 0 }, len }))
      upTo.free()
      past.import(this.doc.export({ mode: 'updates-in-range', spans }))
    } catch {
      // why: a point of another document's history is no point of this one, and the caller says so.
      past.free()
      return null
    }
    try {
      const blocks = past.getMap(SHARED_BLOCKS)
      const ids = blocks.keys() as string[]
      blocks.free()
      return new Map(
        ids.flatMap((id) => {
          const content = contentIn(past, id, labelOf)
          return content === null ? [] : [[id, content] as const]
        }),
      )
    } finally {
      past.free()
    }
  }

  /** The counter `peer`'s operations in the document end before: 0 for a peer it holds nothing of. */
  counterOf(peer: string): number {
    this.doc.commit()
    return (this.doc.oplogVersion().toJSON() as Map<string, number>).get(peer) ?? 0
  }

  /**
   * `peer`'s operations from the counter `from` on, as one update of at most
   * `max` bytes where they can be cut so (D7); null when there are none. An
   * export of one peer's span names that peer alone, which every member
   * checks (D29).
   */
  ownSince(peer: string, from: number, max: number, upTo?: number): OwnSpan | null {
    const end = upTo ?? this.counterOf(peer)
    if (end <= from) return null
    let length = end - from
    for (;;) {
      const bytes = this.doc.export({ mode: 'updates-in-range', spans: [{ id: { peer: peer as Loro.PeerID, counter: from }, len: length }] })
      if (bytes.length <= max || length === 1) return { bytes, end: from + length }
      length = Math.ceil(length / 2)
    }
  }

  /** The whole document, for a window to start its copy from, and for a checkpoint (D28). */
  snapshot(): Uint8Array {
    this.doc.commit()
    return this.doc.export({ mode: 'snapshot' })
  }

  /**
   * A row's text written by another path than a bound editor (an edit in
   * Emacs, a connection), merged as this computer's edit (D42). `base` is the
   * row's text as the index was last given it, which the other path wrote
   * from: what it changed from `base` to `content` is merged with what the
   * document changed from `base` since, the words another member added, in a
   * copy of the row alone (`mergeRow`), so the work follows the row and not
   * the document. With `base` null, or the row still reading as `base`,
   * `content` is written where the document stands. The Loro peer that made
   * the operations, or null when the row has no text here or already reads so.
   */
  setTextFrom(id: string, content: string, base: string | null): string | null {
    this.doc.commit()
    const wrote = this.writeRow(id, content, base)
    if (wrote !== true) return null
    this.doc.commit()
    return this.doc.peerIdStr
  }

  /** Sets the row's text to `content`, merged with what changed since `base`: true when it changed, false when it read so already, null for a row with no text. */
  private writeRow(id: string, content: string, base: string | null): boolean | null {
    const blocks = this.doc.getMap(SHARED_BLOCKS)
    const record: unknown = blocks.get(id)
    const text: unknown = record instanceof loro.LoroMap ? record.get(SHARED_TEXT) : undefined
    try {
      if (!(record instanceof loro.LoroMap) || !(text instanceof loro.LoroText)) return null
      const kind: unknown = record.get('kind')
      const as = typeof kind === 'string' ? (kind as BlockKind) : null
      const theirs = toSharedText(content, as)
      const now = sharedRowOfDelta(text.toDelta())
      const from = base === null ? null : toSharedText(base, as)
      const target = from === null || sameRow(from, now) ? theirs : mergeRow(from, now, theirs)
      if (sameRow(now, target)) return false
      writeText(text, target)
      return true
    } finally {
      release(text)
      release(record)
      blocks.free()
    }
  }

  /** What the document gained since the last save written to its store, in one transaction of it. */
  save(): void {
    this.doc.commit()
    const update = this.doc.export({ mode: 'update', from: this.saved })
    const pending = this.waiting ? this.doc.exportPendingUpdates() : undefined
    const now = this.doc.oplogVersion()
    const gained = this.saved.compare(now) !== 0
    if (!gained && pending === undefined) return
    this.store.transaction(() => {
      if (gained) this.store.keepTaken(BUCKET, [update])
      if (pending !== undefined) this.store.keepTaken(BUCKET, [pending])
    })
    this.saved = now
    this.waiting = false
  }

  /** A fact of the node kept with its document, in the same store. */
  meta(key: string): string | null {
    return this.store.meta(key)
  }

  setMeta(key: string, value: string | null): void {
    this.store.setMeta(key, value)
  }

  /** A row's last write into the index, as the projection recorded it: a hash of the text written, and the text, null where none was kept. */
  written(id: string): { hash: string; text: string | null } | null {
    const kept = this.store.projection(id)
    return kept === undefined ? null : { hash: kept.hash, text: keptText(kept.names) }
  }

  /** Records a row's write into the index: a hash of the text written, and the text, which a later merge of another path's edit starts from (D42). */
  setWritten(id: string, hash: string, text: string): void {
    this.store.project(id, { hash, names: JSON.stringify({ text }) })
  }

  /** `fn` in one transaction of the document's store. */
  transaction<T>(fn: () => T): T {
    return this.store.transaction(fn)
  }

  /** The store, whose one bucket the workspace's translator, applier and repairs write and read (D1). */
  get buckets(): BucketStore {
    return this.store
  }

  /** What the document changed since it stood at `at` (`point`): the records, the lists and the rows put in a list. */
  namesSince(at: DocumentPoint): DocumentNames {
    this.doc.commit()
    const names = noNames()
    nameChanges(this.doc, at, this.doc.frontiers(), names)
    return names
  }

  close(): void {
    this.save()
    this.unsubscribe()
    this.store.close()
  }

  /**
   * Closes the document with its store holding it as one snapshot and no
   * update past it: what a build of many rows leaves (`share-job.ts`), so the
   * next open reads the snapshot and replays nothing.
   */
  closeWhole(): void {
    this.doc.commit()
    const snapshot = this.doc.export({ mode: 'snapshot' })
    this.unsubscribe()
    // The store lets the document's handle go as it takes the snapshot.
    this.store.transaction(() => {
      this.store.replace(BUCKET, snapshot)
    })
    this.store.close()
  }
}

/** Opens the shared document kept at `path`, empty when the store is new. */
export function openSharedDocument(path: string, peer?: bigint): SharedDocument {
  return new SharedDocument(path, peer)
}
