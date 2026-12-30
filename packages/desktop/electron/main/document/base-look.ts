// What a base holds against what this computer holds (backlog #2244). A log another computer never got can be claimed
// by a base that lacks it, since a computer hears of a day only by its log, and a log a base does hold goes after 90
// days whether or not every computer heard it. So each computer looks once at each whole base of its lineage, bucket by
// bucket, by the version of each:
//
//   what the base holds and this document lacks joins the next take, as a log's records do (`missedRecords`);
//   which of this computer's own logs the base holds whole says which may go (`LogVerdict`, `BaseUpkeep`).
//
// Two rules follow, and no edit falls between them. A log goes only once a base holds all of it, by its operations and
// never by the days a manifest names. A base goes only once the computer that takes it away holds all of it
// (`DocumentFolder.finishBase`).

import { present } from '@aleph/shared'
import { askAway } from '../workspace-folder.js'
import { PACK_BUCKETS, type BaseManifest, type DocumentFolder, type DocumentRecord } from './folder.js'
import { sameSeed } from './lineage.js'
import { loro, reaches, versionIn, type Loro } from './loro.js'
import type { BucketStore } from './store.js'

/** The looks' outcome in the store's meta (JSON, `Looked`). */
const LOOKED_META = 'looked'

/** What the newest base looked at says of one of this computer's own logs: whether it holds all of it, the log being `size` bytes then. */
interface LogVerdict {
  size: number
  held: boolean
}

/** What the looks at the folder's bases found, kept over restarts. */
interface Looked {
  /** The lineage they were made in: another one's say nothing. */
  seed: string | null
  /** The bases this document holds all of. */
  taken: string[]
  /** This computer's own logs, by day. */
  logs: Record<string, LogVerdict>
  /** The base found to hold what this document lacks: its writer, the buckets, and their size in bytes, until a take reads them. */
  lacks: { version: string; by: string; bytes: number; buckets: number[] } | null
}

/** What the looks found, in the document's lineage as it is now. */
export function looked(store: BucketStore): Looked {
  const seed = store.meta('seed')
  const raw = store.meta(LOOKED_META)
  const kept = raw === null ? null : (JSON.parse(raw) as Looked)
  return kept?.seed === seed ? kept : { seed, taken: [], logs: {}, lacks: null }
}

function keepLooked(store: BucketStore, l: Looked): void {
  store.setMeta(LOOKED_META, JSON.stringify(l))
}

/** One of this computer's logs that a base is asked about, by bucket: each peer's last operation in it. */
type Asked = Map<number, Array<{ day: string; to: ReadonlyMap<Loro.PeerID, number> }>>

/** A pack's snapshots, one a bucket. What follows a bucket's snapshot still waits for an operation, and counts for neither side. */
const snapshotsIn = (records: readonly DocumentRecord[]): DocumentRecord[] => records.filter(([b], i) => records[i - 1]?.[0] !== b)

/** What was asked of a bucket taken off the list, where its `version` holds it. */
function answer(asked: Asked, b: number, version: ReadonlyMap<Loro.PeerID, number>): void {
  const left = asked.get(b)?.filter(({ to }) => !reaches(version, to)) ?? []
  if (left.length === 0) asked.delete(b)
  else asked.set(b, left)
}

/**
 * A base looked at, a log or a bucket a `yield`: what it holds of this computer's own logs before `today`, which nothing
 * is appended to any more, then the buckets where it holds an operation this document lacks. Throws where a pack won't
 * read, with nothing kept.
 */
export function* lookAtBase(folder: DocumentFolder, store: BucketStore, base: BaseManifest, today: string): Generator<void, void, void> {
  const { asked, logs } = yield* ownLogsAsked(folder, store, today)
  const lacks = { version: base.version, by: base.by, bytes: 0, buckets: [] as number[] }
  for (let pack = 0; pack < base.packs; pack++) {
    for (const [b, bytes] of snapshotsIn(folder.readPack(base, pack))) {
      const version = versionIn(bytes)
      answer(asked, b, version)
      if (!store.reaches(b, version)) {
        lacks.buckets.push(b)
        lacks.bytes += bytes.byteLength
      }
      yield
    }
  }
  // What no bucket of the base answered, it lacks.
  for (const { day } of [...asked.values()].flat()) logs[day] = { ...present(logs[day]), held: false }
  const was = looked(store)
  const newest = was.taken.every((v) => v < base.version)
  const next: Looked = { ...was, logs: newest ? logs : was.logs }
  // Only the bases the folder still holds are remembered.
  const there = new Set(folder.versions())
  if (lacks.buckets.length > 0) keepLooked(store, { ...next, lacks })
  else keepLooked(store, { ...next, taken: [...was.taken.filter((v) => there.has(v)), base.version] })
}

/**
 * This computer's own logs of the days before `today`, by the operations they hold, a log a `yield`. One a sync service
 * keeps online only is asked for, and what an earlier look said of it stands. One of another lineage (#1391) holds
 * nothing of this one.
 */
function* ownLogsAsked(folder: DocumentFolder, store: BucketStore, today: string): Generator<void, { asked: Asked; logs: Record<string, LogVerdict> }, void> {
  const mine = store.meta('seed')
  const before = looked(store).logs
  const asked: Asked = new Map()
  const logs: Record<string, LogVerdict> = {}
  for (const log of folder.logs()) {
    if (log.day >= today) break
    if (log.away !== undefined) {
      const said = before[log.day]
      if (said !== undefined) logs[log.day] = said
      else askAway(log.path, log.away)
      continue
    }
    const { records, seed, end } = folder.readLogFrom(log.path, 0)
    // One that does not start as a log does: what it holds is unknown, so nothing is said of it.
    if (end === 0) continue
    logs[log.day] = { size: log.size, held: true }
    if (sameSeed(seed, mine)) ask(asked, log.day, records)
    yield
  }
  return { asked, logs }
}

/** A log's records joined to what a base is asked about: one entry a bucket. */
function ask(asked: Asked, day: string, records: readonly DocumentRecord[]): void {
  const byBucket = new Map<number, Map<Loro.PeerID, number>>()
  for (const [b, bytes] of records) {
    let to = byBucket.get(b)
    if (to === undefined) byBucket.set(b, (to = new Map<Loro.PeerID, number>()))
    for (const [peer, end] of versionIn(bytes)) to.set(peer, Math.max(end, to.get(peer) ?? 0))
  }
  for (const [b, to] of byBucket) asked.set(b, [...(asked.get(b) ?? []), { day, to }])
}

/** What a base holds that this document lacks, as records a take imports, with the device that wrote the base; and its version, null for one that is no longer whole. */
export interface Missed {
  by: string
  version: string | null
  records: DocumentRecord[]
}

/** What the base last looked at holds that this document lacked (`Missed`); null with nothing found. */
export function missedRecords(folder: DocumentFolder, store: BucketStore): Missed | null {
  const { lacks } = looked(store)
  if (lacks === null) return null
  const base = folder.wholeBase(lacks.version)
  if (base === null) return { by: lacks.by, version: null, records: [] }
  const wanted = new Set(lacks.buckets)
  const records: DocumentRecord[] = []
  let last = -1
  for (const pack of new Set(lacks.buckets.map((b) => Math.floor(b / PACK_BUCKETS)))) {
    for (const [b, bytes] of folder.readPack(base, pack)) {
      if (!wanted.has(b)) continue
      const update = b === last ? bytes : missingFrom(store, b, bytes)
      if (update !== null) records.push([b, update])
      last = b
    }
    store.trim()
  }
  return { by: lacks.by, version: base.version, records }
}

/** The operations of a bucket's `snapshot` that this document lacks, as one update; null for one that won't open, which holds up none of the others. */
function missingFrom(store: BucketStore, b: number, snapshot: Uint8Array): Uint8Array | null {
  let theirs: Loro.LoroDoc
  try {
    theirs = loro.LoroDoc.fromSnapshot(snapshot)
  } catch (err) {
    console.error(`[document] bucket ${String(b)} of a base could not be opened:`, err)
    return null
  }
  const from = store.doc(b).oplogVersion()
  try {
    return theirs.export({ mode: 'update', from })
  } finally {
    from.free()
    theirs.free()
  }
}

/** A take imported what `missedRecords` gave: the document holds all of that base. One that was no longer whole is looked at again, if it is ever whole again. */
export function missedTaken(store: BucketStore, missed: Missed | null): void {
  if (missed === null) return
  const l = looked(store)
  keepLooked(store, { ...l, taken: missed.version === null ? l.taken : [...l.taken, missed.version], lacks: null })
}
