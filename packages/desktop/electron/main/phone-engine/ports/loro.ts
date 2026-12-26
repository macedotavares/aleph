// `loro-crdt` on the phone (M6, docs/plans/m6-phone-peer.md, step 5): the
// surface of loro-crdt 1.17.1 that `document/` calls, over the host's
// `__loro`, which is loro-swift 1.17.1, the same Rust core (decision 2).
// `ports/node-module.ts` hands it to the engine's `require('loro-crdt')`
// (`document/loro.ts`), and the bundle resolves an import of `loro-crdt` here.
//
// A document or a container is a number the host holds until `free`, as
// loro-crdt holds a handle into WebAssembly. A version vector is data, held
// here: the engine reads one and hands it back to `export`. What the engine
// does not call is not here, and a call loro-crdt takes in a form the engine
// never uses (a diff for JSON, a shallow export) throws `not on the phone`.
// `phone-engine/conformance.ts` holds each call to what loro-crdt answers,
// in Node and through the Swift host (`pnpm phone:host-test`).

import { hostGlobal, notOnThePhone } from './host.js'
import type { LoroDiff, LoroImportStatus, LoroKind, LoroOpId, LoroPeer, LoroPort, LoroSpan, LoroVersion } from './host-interface.js'

type PeerLike = LoroPeer | bigint | number
type Bytes = ArrayBufferView | ArrayBuffer

let told: LoroPort | null = null

/** The host's Loro, told once how to make a container's object. */
function host(): LoroPort {
  if (told !== null) return told
  const loro = hostGlobal('__loro')
  loro.wrap(make)
  told = loro
  return loro
}

/** A peer as the host takes it: decimal text. */
function peerText(peer: PeerLike): string {
  return typeof peer === 'string' ? peer : String(peer)
}

/** A handle let go: any later use is the host's TypeError. */
const GONE = -1

/**
 * A container: its number, or 0 for one a diff handed back until it is
 * used (`LoroMaker`), its id once known, and its document's number.
 */
abstract class Container {
  #handle: number
  #id: string | undefined
  readonly #doc: number

  constructor(handle: number, id?: string, doc = 0) {
    this.#handle = handle
    this.#id = id
    this.#doc = doc
  }

  protected get handle(): number {
    if (this.#handle === 0) this.#handle = this.#id === undefined ? GONE : host().container(this.#doc, this.#id)
    return this.#handle
  }

  get id(): string {
    this.#id ??= host().id(this.handle)
    return this.#id
  }

  toJSON(): unknown {
    return host().toJSON(this.handle)
  }

  free(): void {
    if (this.#handle > 0) host().free(this.#handle)
    this.#handle = GONE
  }
}

/** A value to write: never a container, which the host would write as an empty map, and loro-crdt as its handle's pointer or not at all. */
function valueOf(v: unknown): unknown {
  if (v instanceof Container) throw new TypeError('a container is no value: loro-crdt writes one with setContainer, which the engine never calls')
  return v
}

export class LoroMap extends Container {
  get(key: string): unknown {
    return host().mapGet(this.handle, key)
  }

  set(key: string, value: unknown): void {
    host().mapSet(this.handle, key, valueOf(value))
  }

  delete(key: string): void {
    host().mapDelete(this.handle, key)
  }

  keys(): string[] {
    return host().mapKeys(this.handle)
  }

  values(): unknown[] {
    return host().mapValues(this.handle)
  }

  getLastEditor(key: string): LoroPeer | undefined {
    return host().mapLastEditor(this.handle, key)
  }

  ensureMergeableMap(key: string): LoroMap {
    return new LoroMap(host().mapEnsure(this.handle, key, 'Map'))
  }

  ensureMergeableMovableList(key: string): LoroMovableList {
    return new LoroMovableList(host().mapEnsure(this.handle, key, 'MovableList'))
  }
}

export class LoroMovableList extends Container {
  get length(): number {
    return host().listLength(this.handle)
  }

  insert(index: number, value: unknown): void {
    host().listInsert(this.handle, index, valueOf(value))
  }

  push(value: unknown): void {
    host().listPush(this.handle, valueOf(value))
  }

  delete(index: number, count: number): void {
    host().listDelete(this.handle, index, count)
  }

  move(from: number, to: number): void {
    host().listMove(this.handle, from, to)
  }

  set(index: number, value: unknown): void {
    host().listSet(this.handle, index, valueOf(value))
  }

  toArray(): unknown[] {
    return host().listToArray(this.handle)
  }
}

/** A container of a kind the engine never makes (a text, a tree, a list, a counter): read whole, never written. */
export class LoroContainer extends Container {}

/** A container's object, as the host asks for one inside a value. */
function make(kind: LoroKind, handle: number, id: string, doc: number): Container {
  if (kind === 'Map') return new LoroMap(handle, id, doc)
  if (kind === 'MovableList') return new LoroMovableList(handle, id, doc)
  return new LoroContainer(handle, id, doc)
}

/** Each peer's end, as `oplogVersion` and a blob's header read it. */
export class VersionVector {
  readonly #ends: Map<LoroPeer, number>

  constructor(ends: Iterable<readonly [LoroPeer, number]> | null = null) {
    this.#ends = new Map(ends ?? [])
  }

  get(peer: PeerLike): number | undefined {
    return this.#ends.get(peerText(peer) as LoroPeer)
  }

  toJSON(): Map<LoroPeer, number> {
    return new Map(this.#ends)
  }

  /** The version as the host takes it. */
  version(): LoroVersion {
    return [...this.#ends]
  }

  free(): void {
    // Data, held here: nothing in the host to let go.
  }
}

interface CounterSpan {
  start: number
  end: number
}

interface ImportStatus {
  success: Map<LoroPeer, CounterSpan>
  pending: Map<LoroPeer, CounterSpan> | null
}

const spans = (s: readonly LoroSpan[]): Map<LoroPeer, CounterSpan> => new Map(s.map(([peer, start, end]) => [peer, { start, end }]))

function statusOf(s: LoroImportStatus): ImportStatus {
  return { success: spans(s.success), pending: s.pending === null ? null : spans(s.pending) }
}

type ExportMode =
  | { mode: 'snapshot' }
  | { mode: 'update'; from?: VersionVector }
  | { mode: 'updates-in-range'; spans: Array<{ id: { peer: PeerLike; counter: number }; len: number }> }
  | { mode: 'shallow-snapshot' | 'state-only' | 'snapshot-at'; frontiers?: LoroOpId[] }

/**
 * A change read from JSON as loro-crdt gives it: loro-crdt's serializer
 * writes Rust's null and missing values (a change's `msg`, a null in a value)
 * as undefined, each key kept, where JSON's text has null.
 */
function nullsUndefined(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(nullsUndefined)
  if (typeof v !== 'object' || v === null) return v ?? undefined
  const o = v as Record<string, unknown>
  for (const k of Object.keys(o)) o[k] = nullsUndefined(o[k])
  return o
}

/** The number `new LoroDoc()` takes in place of a new document's: a fork's, a snapshot's. */
let adopting: number | null = null

export class LoroDoc {
  #handle: number

  constructor() {
    this.#handle = adopting ?? host().doc()
  }

  static #adopt(handle: number): LoroDoc {
    adopting = handle
    try {
      return new LoroDoc()
    } finally {
      adopting = null
    }
  }

  static fromSnapshot(bytes: Bytes): LoroDoc {
    return LoroDoc.#adopt(host().fromSnapshot(bytes))
  }

  setPeerId(peer: PeerLike): void {
    host().setPeerId(this.#handle, peerText(peer))
  }

  get peerIdStr(): LoroPeer {
    return host().peerId(this.#handle)
  }

  get peerId(): bigint {
    return BigInt(this.peerIdStr)
  }

  import(bytes: Bytes): ImportStatus {
    return statusOf(host().import(this.#handle, bytes))
  }

  importBatch(bytes: readonly Bytes[]): ImportStatus {
    return statusOf(host().importBatch(this.#handle, bytes))
  }

  export(mode: ExportMode): Uint8Array {
    switch (mode.mode) {
      case 'snapshot':
        return host().exportSnapshot(this.#handle)
      case 'update':
        return host().exportUpdates(this.#handle, mode.from?.version() ?? [])
      case 'updates-in-range':
        return host().exportRange(
          this.#handle,
          mode.spans.map((s): LoroSpan => [peerText(s.id.peer) as LoroPeer, s.id.counter, s.id.counter + s.len]),
        )
      default:
        return notOnThePhone(`LoroDoc.export({ mode: '${mode.mode}' })`)
    }
  }

  exportPendingUpdates(): Uint8Array | undefined {
    return host().exportPending(this.#handle)
  }

  getMap(name: string): LoroMap {
    return new LoroMap(host().getMap(this.#handle, name))
  }

  commit(): void {
    host().commit(this.#handle)
  }

  frontiers(): LoroOpId[] {
    return host().frontiers(this.#handle)
  }

  oplogFrontiers(): LoroOpId[] {
    return host().oplogFrontiers(this.#handle)
  }

  oplogVersion(): VersionVector {
    return new VersionVector(host().oplogVersion(this.#handle))
  }

  cmpFrontiers(a: readonly LoroOpId[], b: readonly LoroOpId[]): -1 | 0 | 1 | undefined {
    return host().cmpFrontiers(this.#handle, a, b)
  }

  /** The diff from `from` to `to`; only as the engine asks it, with containers as objects (`forJson` false). */
  diff(from: readonly LoroOpId[], to: readonly LoroOpId[], forJson?: boolean): Array<[string, LoroDiff]> {
    if (forJson !== false) notOnThePhone('LoroDoc.diff for JSON')
    return host().diff(this.#handle, from, to)
  }

  getPathToContainer(id: string): Array<string | number> | undefined {
    return host().pathToContainer(this.#handle, id)
  }

  forkAt(frontiers: readonly LoroOpId[]): LoroDoc {
    return LoroDoc.#adopt(host().forkAt(this.#handle, frontiers))
  }

  // The changes come as JSON text, which has no NaN or infinity: a value of either reads as
  // undefined here, where loro-crdt gives the number. The engine reads a change's id, deps and the
  // containers and keys of its operations (`document.ts`, the text a rejoin took), never its values.
  exportJsonInIdSpan(span: { peer: PeerLike; counter: number; length: number }): unknown[] {
    return host()
      .changesIn(this.#handle, peerText(span.peer), span.counter, span.counter + span.length)
      .map((change) => nullsUndefined(JSON.parse(change)))
  }

  toJSON(): unknown {
    return host().toJSON(this.#handle)
  }

  free(): void {
    if (this.#handle > 0) host().free(this.#handle)
    this.#handle = GONE
  }
}

/** What a blob's header says, its versions as loro-crdt gives them. */
export function decodeImportBlobMeta(
  bytes: Bytes,
  check: boolean,
): {
  partialStartVersionVector: VersionVector
  partialEndVersionVector: VersionVector
  startFrontiers: LoroOpId[]
  startTimestamp: number
  endTimestamp: number
  mode: string
  changeNum: number
} {
  const m = host().decodeMeta(bytes, check)
  return {
    partialStartVersionVector: new VersionVector(m.start),
    partialEndVersionVector: new VersionVector(m.end),
    startFrontiers: m.startFrontiers,
    startTimestamp: m.startTimestamp,
    endTimestamp: m.endTimestamp,
    mode: m.mode,
    changeNum: m.changeNum,
  }
}

/** `loro-crdt` as the engine's files require it (`ports/node-module.ts`). */
export const loroPort = { LoroDoc, LoroMap, LoroMovableList, VersionVector, decodeImportBlobMeta }
