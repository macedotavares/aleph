// `__loro` of the phone's reference host (`phone-host.ts`; M6,
// docs/plans/m6-phone-peer.md, step 5): the Loro port's calls on loro-crdt
// 1.17.1 itself, so `ports/loro.ts` runs in Node as it runs on the phone,
// typed by `phone-engine/ports/host-interface.ts` as the Swift port
// (`LoroPort.swift`) is.

import * as loroCrdt from 'loro-crdt'
import type {
  LoroBlobMeta,
  LoroDiff,
  LoroImportStatus,
  LoroKind,
  LoroMaker,
  LoroOpId,
  LoroPeer,
  LoroPort,
  LoroSpan,
  LoroVersion,
} from '../electron/main/phone-engine/ports/host-interface.js'
import { bytesIn, type Values } from './phone-host-values.js'

type Bytes = ArrayBufferView | ArrayBuffer

/** loro-crdt's own version as the port's: a list of [peer, end] in order of the peers as numbers. */
function versionOf(vv: loroCrdt.VersionVector): LoroVersion {
  return [...vv.toJSON()].sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : 1))
}

const spansOf = (m: Map<loroCrdt.PeerID, loroCrdt.CounterSpan>): LoroSpan[] =>
  [...m].sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : 1)).map(([peer, s]) => [peer, s.start, s.end])

/**
 * `__loro` on loro-crdt 1.17.1 itself, the library the Swift port answers as:
 * the port's numbers held over loro-crdt's handles, so the TypeScript port
 * runs in Node as it runs on the phone. A map's keys come in loro-crdt's
 * order, where the Swift port gives them in order of their names.
 */
export class ReferenceLoro implements LoroPort {
  private readonly held = new Map<number, unknown>()
  private next = 1
  private make: LoroMaker | null = null

  constructor(private readonly v: Values) {
    // loro-crdt's Error objects are this realm's: each call throws them as the engine's realm's
    // errors, as the phone's host makes them. A string loro-crdt throws crosses as it is.
    for (const name of Object.getOwnPropertyNames(ReferenceLoro.prototype)) {
      const method: unknown = Reflect.get(this, name)
      if (name === 'constructor' || typeof method !== 'function') continue
      Object.defineProperty(this, name, {
        value: (...args: unknown[]): unknown => {
          try {
            return (method as (...a: unknown[]) => unknown).apply(this, args)
          } catch (err) {
            if (!(err instanceof Error)) throw err
            const kind = err instanceof TypeError ? 'TypeError' : err instanceof RangeError ? 'RangeError' : 'Error'
            throw this.v.error(kind, err.message)
          }
        },
      })
    }
  }

  private hold(thing: object): number {
    const id = this.next++
    this.held.set(id, thing)
    return id
  }

  private handle(h: unknown): unknown {
    const id = this.v.integer(h, 'The Loro handle')
    const found = this.held.get(id)
    if (found === undefined) throw this.v.error('TypeError', `The Loro handle ${String(id)} is not live`)
    return found
  }

  private doc_(h: unknown): loroCrdt.LoroDoc {
    const found = this.handle(h)
    if (!(found instanceof loroCrdt.LoroDoc)) throw this.v.error('TypeError', 'The Loro handle is no document')
    return found as loroCrdt.LoroDoc
  }

  private map(h: unknown): loroCrdt.LoroMap {
    const found = this.handle(h)
    if (!(found instanceof loroCrdt.LoroMap)) throw this.v.error('TypeError', 'The Loro handle is no map')
    return found as loroCrdt.LoroMap
  }

  private list(h: unknown): loroCrdt.LoroMovableList {
    const found = this.handle(h)
    if (!(found instanceof loroCrdt.LoroMovableList)) throw this.v.error('TypeError', 'The Loro handle is no movable list')
    return found
  }

  private bytes(b: unknown, what: string): Uint8Array {
    const found = bytesIn(b)
    if (found === null) throw this.v.error('TypeError', `${what} must be bytes`)
    return new Uint8Array(found)
  }

  /** A value read, a container in it as the maker's object with a number held (`handle` 0 in a diff: none yet). */
  private out(value: unknown, doc: number | null = null): unknown {
    if (loroCrdt.isContainer(value)) {
      if (this.make === null) throw this.v.error('TypeError', '__loro.wrap was not called before a container was handed back')
      const kind = value.kind() as LoroKind
      return doc === null ? this.make(kind, this.hold(value), value.id, 0) : this.make(kind, 0, value.id, doc)
    }
    return this.there(value)
  }

  /** A value of loro-crdt's in the engine's realm: its bytes, at any depth, made there, as the phone's host makes them. */
  private there(value: unknown): unknown {
    if (value instanceof Uint8Array) return this.v.bytes(value)
    if (Array.isArray(value)) return value.map((x: unknown) => this.there(x))
    if (typeof value !== 'object' || value === null) return value
    return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, this.there(x)]))
  }

  /**
   * A value of the engine's realm as loro-crdt takes it: its bytes, at any
   * depth, made in this realm, where loro-crdt knows them for bytes. The rest
   * is as loro-crdt reads it in any realm: an object by its own enumerable
   * keys, a list's hole as a hole.
   */
  private here(value: unknown): loroCrdt.Value {
    if (Object.prototype.toString.call(value) === '[object Uint8Array]') return new Uint8Array(value as Uint8Array)
    if (Array.isArray(value)) return value.map((x: unknown) => this.here(x))
    if (typeof value !== 'object' || value === null || ArrayBuffer.isView(value)) return value as loroCrdt.Value
    return Object.fromEntries(Object.keys(value).map((k) => [k, this.here((value as Record<string, unknown>)[k])]))
  }

  private status(s: loroCrdt.ImportStatus): LoroImportStatus {
    // loro-crdt gives null for no pending operations, where its declarations say undefined.
    const pending: unknown = s.pending
    return { success: spansOf(s.success), pending: pending instanceof Map ? spansOf(pending as Map<loroCrdt.PeerID, loroCrdt.CounterSpan>) : null }
  }

  wrap(make: LoroMaker): void {
    this.make = make
  }

  doc(): number {
    return this.hold(new loroCrdt.LoroDoc())
  }

  fromSnapshot(bytes: Bytes): number {
    return this.hold(loroCrdt.LoroDoc.fromSnapshot(this.bytes(bytes, 'The snapshot')))
  }

  free(handle: number): void {
    const found = this.held.get(handle) as { free?: () => void } | undefined
    this.held.delete(handle)
    found?.free?.()
  }

  container(doc: number, id: string): number {
    const found = this.doc_(doc).getContainerById(id as loroCrdt.ContainerID)
    if (found === undefined) throw this.v.error('TypeError', `The document holds no container ${id}`)
    return this.hold(found)
  }

  setPeerId(doc: number, peer: string): void {
    this.doc_(doc).setPeerId(peer as LoroPeer)
  }

  peerId(doc: number): LoroPeer {
    return this.doc_(doc).peerIdStr
  }

  import(doc: number, bytes: Bytes): LoroImportStatus {
    return this.status(this.doc_(doc).import(this.bytes(bytes, 'The bytes to import')))
  }

  importBatch(doc: number, bytes: readonly Bytes[]): LoroImportStatus {
    return this.status(this.doc_(doc).importBatch(bytes.map((b) => this.bytes(b, 'A blob of the batch'))))
  }

  exportSnapshot(doc: number): Uint8Array {
    return this.v.bytes(this.doc_(doc).export({ mode: 'snapshot' }))
  }

  exportUpdates(doc: number, from: LoroVersion): Uint8Array {
    return this.v.bytes(this.doc_(doc).export({ mode: 'update', from: new loroCrdt.VersionVector(new Map(from)) }))
  }

  exportRange(doc: number, spans: readonly LoroSpan[]): Uint8Array {
    const ranges = spans.map(([peer, start, end]) => ({ id: { peer, counter: start }, len: end - start }))
    return this.v.bytes(this.doc_(doc).export({ mode: 'updates-in-range', spans: ranges }))
  }

  exportPending(doc: number): Uint8Array | undefined {
    const pending = this.doc_(doc).exportPendingUpdates()
    return pending === undefined ? undefined : this.v.bytes(pending)
  }

  getMap(doc: number, name: string): number {
    return this.hold(this.doc_(doc).getMap(name))
  }

  commit(doc: number): void {
    this.doc_(doc).commit()
  }

  frontiers(doc: number): LoroOpId[] {
    return this.doc_(doc).frontiers()
  }

  oplogFrontiers(doc: number): LoroOpId[] {
    return this.doc_(doc).oplogFrontiers()
  }

  oplogVersion(doc: number): LoroVersion {
    return versionOf(this.doc_(doc).oplogVersion())
  }

  cmpFrontiers(doc: number, a: readonly LoroOpId[], b: readonly LoroOpId[]): -1 | 0 | 1 | undefined {
    return this.doc_(doc).cmpFrontiers([...a], [...b])
  }

  diff(doc: number, from: readonly LoroOpId[], to: readonly LoroOpId[]): Array<[string, LoroDiff]> {
    return this.doc_(doc)
      .diff([...from], [...to], false)
      .map(([id, d]): [string, LoroDiff] => {
        if (d.type === 'map') return [id, { type: 'map', updated: Object.fromEntries(Object.entries(d.updated).map(([k, x]) => [k, this.out(x, doc)])) }]
        if (d.type === 'list')
          return [id, { type: 'list', diff: d.diff.map((s) => (s.insert !== undefined ? { insert: s.insert.map((x) => this.out(x, doc)) } : s)) }]
        if (d.type === 'counter') return [id, d]
        throw this.v.error('Error', `not on the phone: a diff of a ${d.type}`)
      })
  }

  pathToContainer(doc: number, id: string): Array<string | number> | undefined {
    return this.doc_(doc).getPathToContainer(id as loroCrdt.ContainerID)
  }

  forkAt(doc: number, frontiers: readonly LoroOpId[]): number {
    return this.hold(this.doc_(doc).forkAt([...frontiers]))
  }

  changesIn(doc: number, peer: string, start: number, end: number): string[] {
    return (
      this.doc_(doc)
        .exportJsonInIdSpan({ peer: peer as LoroPeer, counter: start, length: end - start })
        // As Loro's serializer writes a change: a missing value (`msg`) as null.
        .map((c) => JSON.stringify(c, (_key, value: unknown) => value ?? null))
    )
  }

  toJSON(handle: number): unknown {
    return this.there((this.handle(handle) as { toJSON(): unknown }).toJSON())
  }

  decodeMeta(bytes: Bytes, check: boolean): LoroBlobMeta {
    const m = loroCrdt.decodeImportBlobMeta(this.bytes(bytes, 'The blob'), check)
    return {
      start: versionOf(m.partialStartVersionVector),
      end: versionOf(m.partialEndVersionVector),
      startFrontiers: m.startFrontiers,
      startTimestamp: m.startTimestamp,
      endTimestamp: m.endTimestamp,
      mode: m.mode,
      changeNum: m.changeNum,
    }
  }

  id(container: number): string {
    return (this.handle(container) as { id: string }).id
  }

  mapGet(map: number, key: string): unknown {
    return this.out(this.map(map).get(key))
  }

  mapSet(map: number, key: string, value: unknown): void {
    this.map(map).set(key, this.here(value))
  }

  mapDelete(map: number, key: string): void {
    this.map(map).delete(key)
  }

  mapKeys(map: number): string[] {
    return this.map(map)
      .keys()
      .map((k: unknown) => String(k))
  }

  mapValues(map: number): unknown[] {
    return this.map(map)
      .values()
      .map((x: unknown) => this.out(x))
  }

  mapEnsure(map: number, key: string, kind: 'Map' | 'MovableList'): number {
    const m = this.map(map)
    return this.hold(kind === 'Map' ? m.ensureMergeableMap(key) : m.ensureMergeableMovableList(key))
  }

  mapLastEditor(map: number, key: string): LoroPeer | undefined {
    return this.map(map).getLastEditor(key)
  }

  listInsert(list: number, index: number, value: unknown): void {
    this.list(list).insert(index, this.here(value))
  }

  listPush(list: number, value: unknown): void {
    this.list(list).push(this.here(value))
  }

  listDelete(list: number, index: number, count: number): void {
    this.list(list).delete(index, count)
  }

  listMove(list: number, from: number, to: number): void {
    this.list(list).move(from, to)
  }

  listSet(list: number, index: number, value: unknown): void {
    this.list(list).set(index, this.here(value))
  }

  listToArray(list: number): unknown[] {
    return this.list(list)
      .toArray()
      .map((x: unknown) => this.out(x))
  }

  listLength(list: number): number {
    return this.list(list).length
  }
}
